import { db } from "@/lib/db";
import { formatINR } from "@/lib/format";
import { sendEmail, emailButton } from "@/lib/email";
import { notifyUser } from "@/lib/notifications";

/**
 * Shared UPI payment state machine — used by BOTH the signed webhook and the
 * customer status poll so whichever arrives first wins and the other no-ops.
 *
 * Transitions (idempotent, stale-event safe):
 *  - order.paid         → paymentStatus PAID (unless already PAID/REFUNDED),
 *                         status PLACED → CONFIRMED + confirmedAt, events,
 *                         notification + email
 *  - order.expired / failed / timeout → paymentStatus FAILED only while PENDING
 *                         (a late expiry must never overwrite a paid order)
 *  - order.under_review → OrderEvent note + notification (status untouched)
 *
 * Returns the updated order payment fields (or null when nothing changed).
 */
export async function applyUpiPaymentState(opts: {
  order: { id: string; paymentStatus: string; status: string };
  event: "order.paid" | "order.expired" | "order.under_review" | null;
  upiOrderId: string;
  note?: string;
}): Promise<{ paymentStatus: string; status: string } | null> {
  const { order, event, upiOrderId } = opts;
  if (!event) return null;

  if (event === "order.paid") {
    // Already paid/refunded (webhook beat the poll here) → idempotent no-op
    if (order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED") return null;

    const updated = await db.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: "PAID",
        paymentId: upiOrderId,
        ...(order.status === "PLACED"
          ? { status: "CONFIRMED", confirmedAt: new Date() }
          : {}),
      },
      select: { id: true, paymentStatus: true, status: true, orderNumber: true, total: true },
    });

    await db.orderEvent.createMany({
      data: [
        { orderId: order.id, type: "PAYMENT", value: "PAID", note: `UPI payment captured (gateway order ${upiOrderId}) — ${opts.note ?? "webhook"}`, createdBy: "system" },
        ...(order.status === "PLACED"
          ? [{ orderId: order.id, type: "STATUS", value: "CONFIRMED", note: "Auto-confirmed after UPI payment", createdBy: "system" }]
          : []),
      ],
    });

    const withUser = await db.order.findUnique({
      where: { id: order.id },
      select: { userId: true, orderNumber: true, total: true, user: { select: { email: true, name: true } } },
    });

    notifyUser({
      userId: withUser!.userId,
      type: "ORDER",
      title: "UPI payment received",
      body: `Your payment of ${formatINR(withUser!.total)} for order ${withUser!.orderNumber} was successful. The order is confirmed.`,
      link: "/orders",
    });

    sendEmail({
      to: withUser!.user.email,
      subject: `Payment received — order ${withUser!.orderNumber}`,
      html: `
        <p>Hi ${withUser!.user.name}, your UPI payment of <strong>${formatINR(withUser!.total)}</strong> for order
        <strong>${withUser!.orderNumber}</strong> was successful. The order is confirmed and will be shipped soon.</p>
        ${emailButton(`/#/orders`, "Track my order")}
      `,
    }).catch(() => null);

    return { paymentStatus: updated.paymentStatus, status: updated.status };
  }

  if (event === "order.expired") {
    // Only while still PENDING — a late expiry must never overwrite a paid order
    if (order.paymentStatus !== "PENDING") return null;

    const updated = await db.order.update({
      where: { id: order.id },
      data: { paymentStatus: "FAILED" },
      select: { paymentStatus: true, status: true },
    });
    await db.orderEvent.create({
      data: { orderId: order.id, type: "PAYMENT", value: "FAILED", note: `UPI payment window expired (gateway order ${upiOrderId}) — ${opts.note ?? "webhook"}`, createdBy: "system" },
    });

    const withUser = await db.order.findUnique({
      where: { id: order.id },
      select: { userId: true, orderNumber: true },
    });
    if (withUser) {
      notifyUser({
        userId: withUser.userId,
        type: "ORDER",
        title: "UPI payment window expired",
        body: `We did not receive a UPI payment for order ${withUser.orderNumber} in time. The order is on hold — reorder or contact support if you already paid.`,
        link: "/orders",
      });
    }
    return { paymentStatus: updated.paymentStatus, status: updated.status };
  }

  if (event === "order.under_review") {
    if (order.paymentStatus === "PAID") return null;
    await db.orderEvent.create({
      data: { orderId: order.id, type: "NOTE", value: "UPI_UNDER_REVIEW", note: `UPI payment is under manual review (gateway order ${upiOrderId})`, createdBy: "system" },
    });
    const withUser = await db.order.findUnique({
      where: { id: order.id },
      select: { userId: true, orderNumber: true },
    });
    if (withUser) {
      notifyUser({
        userId: withUser.userId,
        type: "ORDER",
        title: "Payment under review",
        body: `Your UPI payment for order ${withUser.orderNumber} is being verified manually. We'll confirm shortly.`,
        link: "/orders",
      });
    }
    return { paymentStatus: order.paymentStatus, status: order.status };
  }

  return null;
}
