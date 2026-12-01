import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdmin } from "@/lib/audit";

type Params = { params: Promise<{ id: string }> };

// GET /api/admin/users/[id] — Customer 360: profile, order stats, recent orders, addresses
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();
    const { id } = await params;

    const [user, statusGroups, allAgg, activeAgg, orders, addresses] = await Promise.all([
      db.user.findUnique({
        where: { id },
        select: {
          id: true, name: true, email: true, phone: true,
          role: true, status: true, avatar: true, createdAt: true,
        },
      }),
      db.order.groupBy({ by: ["status"], where: { userId: id }, _count: { _all: true } }),
      db.order.aggregate({
        where: { userId: id },
        _count: true,
        _min: { createdAt: true },
        _max: { createdAt: true },
      }),
      db.order.aggregate({
        where: { userId: id, status: { not: "CANCELLED" } },
        _sum: { total: true },
        _count: true,
      }),
      db.order.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true, orderNumber: true, createdAt: true, total: true,
          status: true, paymentStatus: true, paymentMethod: true,
          _count: { select: { items: true } },
        },
      }),
      db.address.findMany({
        where: { userId: id },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        select: {
          id: true, fullName: true, phone: true, line1: true, line2: true,
          city: true, state: true, pincode: true, isDefault: true,
        },
      }),
    ]);

    if (!user) return notFound("User not found");

    const statusCount = (status: string) =>
      statusGroups.find((g) => g.status === status)?._count._all ?? 0;
    const lifetimeValue = activeAgg._sum.total ?? 0;

    return json({
      user: { ...user, createdAt: user.createdAt.toISOString() },
      stats: {
        totalOrders: allAgg._count,
        deliveredOrders: statusCount("DELIVERED"),
        cancelledOrders: statusCount("CANCELLED"),
        lifetimeValue,
        avgOrderValue: activeAgg._count > 0 ? Math.round(lifetimeValue / activeAgg._count) : 0,
        firstOrderAt: allAgg._min.createdAt ? allAgg._min.createdAt.toISOString() : null,
        lastOrderAt: allAgg._max.createdAt ? allAgg._max.createdAt.toISOString() : null,
      },
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        createdAt: o.createdAt.toISOString(),
        total: o.total,
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        itemCount: o._count.items,
      })),
      addresses,
    });
  } catch (error) {
    return serverError(error);
  }
}

// PATCH /api/admin/users/[id] — block/unblock or change role
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();
    const { id } = await params;

    if (id === admin.id) return badRequest("You cannot modify your own admin account here");

    const user = await db.user.findUnique({ where: { id } });
    if (!user) return notFound("User not found");

    const body = await req.json();
    const data: Record<string, unknown> = {};
    if (body.status !== undefined && ["ACTIVE", "BLOCKED"].includes(body.status)) data.status = body.status;
    if (body.role !== undefined && ["CUSTOMER", "ADMIN"].includes(body.role)) data.role = body.role;

    // Blocking an account must also kill their live sessions — the status
    // check in getSessionUser already 401s blocked users on the next request,
    // but bumping tokenVersion additionally invalidates any token version
    // logic and mobile Bearer tokens immediately.
    if (data.status === "BLOCKED") data.tokenVersion = { increment: 1 };

    const updated = await db.user.update({
      where: { id },
      data,
      select: { id: true, name: true, email: true, role: true, status: true },
    });
    // Audit: one entry per semantic change (role / block status)
    if (body.role !== undefined && data.role !== undefined && data.role !== user.role) {
      void logAdmin(admin, "user.role_change", "User", id, `Changed role of ${updated.email}: ${user.role} → ${data.role}`);
    }
    if (body.status !== undefined && data.status !== undefined && data.status !== user.status) {
      void logAdmin(
        admin, data.status === "BLOCKED" ? "user.block" : "user.unblock", "User", id,
        `${data.status === "BLOCKED" ? "Blocked" : "Unblocked"} ${updated.email}`
      );
    }
    return json({ user: updated });
  } catch (error) {
    return serverError(error);
  }
}
