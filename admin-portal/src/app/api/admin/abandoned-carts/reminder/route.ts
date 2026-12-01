import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { formatINR } from "@/lib/format";
import { logAdmin } from "@/lib/audit";
import { loadStaleCartItems, groupStaleCarts } from "../helpers";

/**
 * POST /api/admin/abandoned-carts/reminder — { userId }
 * Creates an in-app cart-recovery Notification for the customer (type SYSTEM,
 * linking to their cart) + writes a "cart.reminder" audit entry.
 */
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();

    const body = await req.json();
    const userId = String(body.userId ?? "");
    if (!userId) return badRequest("userId is required");

    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, status: true },
    });
    if (!user) return badRequest("Customer not found");
    if (user.status === "BLOCKED") return badRequest("This customer is blocked");

    // Load ONLY this user's stale items (scoped query + grouped) so the message
    // reflects the real cart without scanning every customer's carts.
    const items = await loadStaleCartItems({ userId });
    const cart = groupStaleCarts(items)[0];
    if (!cart) return badRequest("This customer has no abandoned cart");

    const value = formatINR(cart.totalValue);
    const notification = await db.notification.create({
      data: {
        userId,
        type: "SYSTEM", // existing Notification type value (ORDER | RETURN | STOCK | SYSTEM)
        title: "You left items in your cart",
        body: `Your cart still has ${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"} worth ${value}. Checkout before they sell out!`,
        link: "/cart",
      },
    });

    // Audit (fire-and-forget — never blocks the response)
    void logAdmin(
      admin,
      "cart.reminder",
      "User",
      userId,
      `Sent cart-recovery reminder to ${user.email} (${cart.itemCount} items, ${value})`
    );

    return json({ ok: true, notificationId: notification.id, itemCount: cart.itemCount, total: cart.totalValue });
  } catch (error) {
    return serverError(error);
  }
}
