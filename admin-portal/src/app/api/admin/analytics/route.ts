import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";

// GET /api/admin/analytics?days=30 — dashboard analytics section.
// days: 7 | 30 | 90 (default 30). One bounded findMany + in-memory aggregation
// (order volume is tiny; avoids N+1 and heavy groupBy chains).
//
// Revenue definition — matches the existing /api/admin/stats "Total Revenue"
// stat card for consistency: an order contributes revenue when its
// paymentStatus is "PAID" (COD turns PAID on delivery; REFUNDED / FAILED /
// PENDING are other enum values and therefore excluded automatically).
// Orders-per-day counts non-cancelled orders; statusSplit counts ALL statuses.
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();

    const raw = req.nextUrl.searchParams.get("days");
    const days = raw === null ? 30 : Number(raw);
    if (!Number.isInteger(days) || ![7, 30, 90].includes(days)) {
      return badRequest("days must be 7, 30 or 90");
    }

    // Window: last `days` days *including* today's partial day (local time).
    const now = new Date();
    const windowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));

    const orders = await db.order.findMany({
      where: { createdAt: { gte: windowStart } },
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        total: true,
        createdAt: true,
        items: {
          select: {
            name: true,
            price: true,
            quantity: true,
            product: { select: { category: { select: { name: true } } } },
          },
        },
      },
    });

    // ---- Zero-filled day buckets -------------------------------------------
    const dayKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    const revenueByDay: { date: string; revenue: number; orders: number }[] = [];
    const ordersByDay: { date: string; orders: number }[] = [];
    const bucketIndex = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const day = new Date(windowStart.getFullYear(), windowStart.getMonth(), windowStart.getDate() + i);
      const key = dayKey(day);
      bucketIndex.set(key, i);
      revenueByDay.push({ date: key, revenue: 0, orders: 0 });
      ordersByDay.push({ date: key, orders: 0 });
    }

    // ---- Aggregators ---------------------------------------------------------
    const productAgg = new Map<string, { name: string; units: number; revenue: number }>();
    const categoryAgg = new Map<string, { revenue: number; orders: Set<string> }>();
    const paymentAgg = new Map<string, { orders: number; revenue: number }>();
    const statusAgg = new Map<string, number>();

    for (const order of orders) {
      const idx = bucketIndex.get(dayKey(order.createdAt));
      const nonCancelled = order.status !== "CANCELLED";
      const paid = order.paymentStatus === "PAID";

      // statusSplit: counts across ALL statuses (cancelled included)
      statusAgg.set(order.status, (statusAgg.get(order.status) ?? 0) + 1);

      // orders-per-day: non-cancelled orders
      if (idx !== undefined && nonCancelled) {
        ordersByDay[idx].orders++;
        revenueByDay[idx].orders++;
      }

      // paymentSplit: order volume (non-cancelled) + collected revenue (paid)
      if (nonCancelled || paid) {
        const pay = paymentAgg.get(order.paymentMethod) ?? { orders: 0, revenue: 0 };
        if (nonCancelled) pay.orders++;
        if (paid) pay.revenue += order.total;
        paymentAgg.set(order.paymentMethod, pay);
      }

      // revenue + item-level stats: paid orders only
      if (!paid) continue;
      if (idx !== undefined) revenueByDay[idx].revenue += order.total;

      for (const item of order.items) {
        const lineRevenue = item.price * item.quantity; // price snapshot × qty

        const product = productAgg.get(item.name) ?? { name: item.name, units: 0, revenue: 0 };
        product.units += item.quantity;
        product.revenue += lineRevenue;
        productAgg.set(item.name, product);

        const categoryName = item.product?.category?.name ?? "Uncategorised";
        const category = categoryAgg.get(categoryName) ?? { revenue: 0, orders: new Set<string>() };
        category.revenue += lineRevenue;
        category.orders.add(order.id);
        categoryAgg.set(categoryName, category);
      }
    }

    return json({
      days,
      revenueByDay,
      ordersByDay,
      topProducts: [...productAgg.values()]
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8)
        .map((p) => ({ name: p.name, units: p.units, revenue: p.revenue })),
      categorySplit: [...categoryAgg.entries()]
        .map(([category, c]) => ({ category, revenue: c.revenue, orders: c.orders.size }))
        .sort((a, b) => b.revenue - a.revenue),
      paymentSplit: [...paymentAgg.entries()]
        .map(([method, p]) => ({ method, orders: p.orders, revenue: p.revenue }))
        .sort((a, b) => b.orders - a.orders),
      statusSplit: [...statusAgg.entries()]
        .map(([status, count]) => ({ status, orders: count }))
        .sort((a, b) => b.orders - a.orders),
    });
  } catch (error) {
    return serverError(error);
  }
}
