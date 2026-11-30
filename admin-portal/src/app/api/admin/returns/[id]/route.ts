import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { notifyUser } from "@/lib/notifications";
import { logAdmin } from "@/lib/audit";
import { sendEmail, emailButton } from "@/lib/email";
import { formatINR, formatDate } from "@/lib/format";
import { adminReturnInclude, serializeAdminReturn } from "../serialize";

type Params = { params: Promise<{ id: string }> };

// Allowed transitions of the RMA state machine.
const TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  approve: { from: ["REQUESTED"], to: "APPROVED" },
  reject: { from: ["REQUESTED", "APPROVED"], to: "REJECTED" },
  schedule_pickup: { from: ["APPROVED"], to: "PICKUP_SCHEDULED" },
  pickup: { from: ["PICKUP_SCHEDULED"], to: "PICKED_UP" },
  initiate_refund: { from: ["PICKED_UP"], to: "REFUND_INITIATED" },
  refund: { from: ["REFUND_INITIATED", "PICKED_UP"], to: "REFUNDED" },
  cancel: { from: ["REQUESTED", "APPROVED"], to: "CANCELLED" },
};

const DEFAULT_NOTES: Record<string, string> = {
  APPROVED: "Return approved",
  REJECTED: "Return rejected",
  PICKUP_SCHEDULED: "Pickup scheduled",
  PICKED_UP: "Package picked up by courier",
  REFUND_INITIATED: "Refund initiated",
  REFUNDED: "Refund processed",
  CANCELLED: "Return cancelled",
};

// Human verbs for illegal-transition error messages, e.g. "Cannot approve a return in status REFUNDED"
const ACTION_VERBS: Record<string, string> = {
  approve: "approve",
  reject: "reject",
  schedule_pickup: "schedule pickup for",
  pickup: "mark picked up",
  initiate_refund: "initiate a refund for",
  refund: "mark refunded",
  cancel: "cancel",
};

/** PATCH /api/admin/returns/[id] — process a return request.
 *  Body: { action, note?, pickupDate?, restock? }
 *  Actions: approve | reject | schedule_pickup | pickup | initiate_refund | refund | cancel
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();

    const { id } = await params;
    const body = await req.json();
    const action = String(body.action ?? "");
    const transition = TRANSITIONS[action];
    if (!transition) return badRequest("Unknown action");

    const note = body.note ? String(body.note).slice(0, 500) : null;

    const ret = await db.returnRequest.findUnique({ where: { id }, include: adminReturnInclude });
    if (!ret) return notFound("Return request not found");
    if (!transition.from.includes(ret.status)) {
      return badRequest(`Cannot ${ACTION_VERBS[action]} a return in status ${ret.status}`);
    }

    // ---- Per-action data ----
    const data: { status: string; adminNote?: string | null; pickupDate?: Date | null; refundedAt?: Date } = {
      status: transition.to,
    };
    let pickupDate: Date | null = null;

    if (action === "reject") data.adminNote = note; // rejection reason is kept on the record
    if (action === "schedule_pickup") {
      pickupDate = body.pickupDate ? new Date(String(body.pickupDate)) : null;
      if (!pickupDate || Number.isNaN(pickupDate.getTime())) {
        return badRequest("A valid pickup date is required");
      }
      data.pickupDate = pickupDate;
    }
    if (action === "refund") data.refundedAt = new Date();

    const eventNote =
      note ??
      (pickupDate
        ? `Pickup scheduled for ${formatDate(pickupDate)}`
        : DEFAULT_NOTES[transition.to]);
    const pickupLabel = pickupDate ? formatDate(pickupDate) : "";

    // ---- Apply transition (+ restock on refund) atomically ----
    const updated = await db.$transaction(async (tx) => {
      const next = await tx.returnRequest.update({ where: { id: ret.id }, data, include: adminReturnInclude });
      await tx.returnEvent.create({
        data: { returnId: ret.id, status: transition.to, note: eventNote, createdBy: admin.email },
      });

      if (action === "refund" && body.restock !== false) {
        // Put the returned units back into stock — variant stock first (restock
        // routing), then the product aggregate (preserves the sum invariant)
        for (const item of ret.items) {
          const variantId = item.variantId || item.orderItem.variantId;
          if (variantId) {
            await tx.productVariant.updateMany({
              where: { id: variantId },
              data: { stock: { increment: item.quantity } },
            });
          }
          await tx.product.updateMany({
            where: { id: item.orderItem.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      // ---- Order-level effects of a completed refund ----
      if (action === "refund") {
        const orderItems = await tx.orderItem.findMany({ where: { orderId: ret.orderId }, select: { id: true, quantity: true } });
        const refundedReturns = await tx.returnRequest.findMany({
          where: { orderId: ret.orderId, status: "REFUNDED" },
          select: { items: { select: { orderItemId: true, quantity: true } } },
        });
        const returnedQty = new Map<string, number>();
        for (const r of refundedReturns) {
          for (const it of r.items) returnedQty.set(it.orderItemId, (returnedQty.get(it.orderItemId) ?? 0) + it.quantity);
        }
        const fullyRefunded = orderItems.every((oi) => (returnedQty.get(oi.id) ?? 0) >= oi.quantity);

        if (fullyRefunded) {
          await tx.order.update({ where: { id: ret.orderId }, data: { paymentStatus: "REFUNDED" } });
          await tx.orderEvent.create({
            data: {
              orderId: ret.orderId,
              type: "PAYMENT",
              value: "REFUNDED",
              note: "Order fully refunded via return",
              createdBy: admin.email,
            },
          });
        } else {
          await tx.orderEvent.create({
            data: {
              orderId: ret.orderId,
              type: "NOTE",
              note: `Partial refund of ${formatINR(ret.refundAmount)} processed`,
              createdBy: admin.email,
            },
          });
        }
      }

      return next;
    });

    // ---- Customer notification (fire-and-forget) ----
    const customer = await db.user.findUnique({ where: { id: ret.userId }, select: { name: true, email: true } });
    const orderNumber = ret.order.orderNumber;
    const refundAmount = formatINR(ret.refundAmount);

    const messages: Record<string, { title: string; body: string }> = {
      APPROVED: {
        title: "Return approved",
        body: `Your return request for order ${orderNumber} has been approved — pickup will be scheduled soon.`,
      },
      REJECTED: {
        title: "Return request rejected",
        body: `Your return request for order ${orderNumber} was rejected.${note ? ` Reason: ${note}` : ""}`,
      },
      PICKUP_SCHEDULED: {
        title: "Return pickup scheduled",
        body: `Pickup for your return (order ${orderNumber}) is scheduled for ${pickupLabel}. Please keep the items packed.`,
      },
      PICKED_UP: {
        title: "Return picked up",
        body: `Your return package for order ${orderNumber} has been picked up. Refund of ${refundAmount} will be processed after inspection.`,
      },
      REFUND_INITIATED: {
        title: "Refund initiated",
        body: `A refund of ${refundAmount} for order ${orderNumber} has been initiated to your original payment method.`,
      },
      REFUNDED: {
        title: "Refund processed",
        body: `Your refund of ${refundAmount} for order ${orderNumber} has been processed. It should reflect in your account within 5-7 business days.`,
      },
      CANCELLED: {
        title: "Return request cancelled",
        body: `Your return request for order ${orderNumber} has been cancelled. Contact support if this was unexpected.`,
      },
    };
    const message = messages[transition.to];

    notifyUser({
      userId: ret.userId,
      type: "RETURN",
      title: message.title,
      body: message.body,
      link: "/orders",
    });

    // ---- Email (best-effort, never blocks the response) ----
    if (customer?.email) {
      const settings = await db.siteSetting.findUnique({ where: { id: "singleton" }, select: { storeUrl: true } });
      const storeUrl = settings?.storeUrl || req.headers.get("origin") || "";
      const link = storeUrl ? `${storeUrl}/#/orders` : "";
      sendEmail({
        to: customer.email,
        subject: `${message.title} — order ${orderNumber}`,
        html: `
          <p>Hi ${customer.name},</p>
          <p>${message.body}</p>
          <p>Return refund amount: <strong>${refundAmount}</strong></p>
          ${link ? emailButton(link, "View my orders") : ""}
        `,
      }).catch(() => null);
    }

    // ---- Audit (fire-and-forget) ----
    void logAdmin(
      admin,
      action === "refund" ? "return.refund" : "return.update",
      "Return",
      ret.id,
      `Return for order ${orderNumber}: ${eventNote}${action === "refund" ? ` (refund of ${refundAmount})` : ""}`
    );

    return json({ return: serializeAdminReturn(updated) });
  } catch (error) {
    return serverError(error);
  }
}
