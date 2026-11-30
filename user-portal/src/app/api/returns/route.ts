import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, serverError, unauthorized, isValidId } from "@/lib/api-helpers";
import { requireUser } from "@/lib/auth";
import { notifyUser } from "@/lib/notifications";
import { sendEmail, emailButton } from "@/lib/email";
import { formatINR } from "@/lib/format";
import {
  RETURN_WINDOW_DAYS,
  RETURN_REASONS,
  NON_BLOCKING_RETURN_STATUSES,
  returnInclude,
  serializeReturn,
} from "./serialize";

// GET /api/returns — my return requests (most recent 50)
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized();

    const returns = await db.returnRequest.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: returnInclude,
    });
    return json({ returns: returns.map(serializeReturn) });
  } catch (error) {
    return serverError(error);
  }
}

/**
 * POST /api/returns — request a return / exchange for a delivered order.
 * Body: { orderId, reason, comment?, items: [{ orderItemId, quantity }] }
 * Refund amount is recomputed server-side from the order's line prices (paise).
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized("Sign in to request a return");

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId ?? "");
    const reason = String(body.reason ?? "");
    const comment = body.comment ? String(body.comment).slice(0, 500) : null;
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];

    if (!orderId || !isValidId(orderId)) return badRequest("Missing order");
    if (!(RETURN_REASONS as readonly string[]).includes(reason)) return badRequest("Please select a valid return reason");

    // ---- Order eligibility ----
    const order = await db.order.findFirst({
      where: { id: orderId, userId: user.id },
      include: { items: true },
    });
    if (!order) return notFound("Order not found");
    if (order.status !== "DELIVERED") return badRequest("Returns can only be requested for delivered orders");
    if (!order.deliveredAt) return badRequest("Delivery date is missing — please contact support");

    const windowEnd = new Date(order.deliveredAt);
    windowEnd.setDate(windowEnd.getDate() + RETURN_WINDOW_DAYS);
    if (windowEnd < new Date()) {
      return badRequest(`The ${RETURN_WINDOW_DAYS}-day return window for this order has passed`);
    }

    const existing = await db.returnRequest.findFirst({
      where: { orderId: order.id, status: { notIn: [...NON_BLOCKING_RETURN_STATUSES] } },
      select: { id: true },
    });
    if (existing) return badRequest("A return request already exists for this order");

    // ---- Items: validate against the order's line items ----
    if (rawItems.length === 0) return badRequest("Select at least one item to return");

    const orderItemMap = new Map(order.items.map((it) => [it.id, it]));
    const seen = new Set<string>();
    const lines: { orderItemId: string; quantity: number; amount: number; variantId: string }[] = [];
    let refundAmount = 0;

    for (const raw of rawItems) {
      const item = raw as { orderItemId?: unknown; quantity?: unknown };
      const orderItemId = String(item.orderItemId ?? "");
      const quantity = Number(item.quantity);
      const orderItem = orderItemMap.get(orderItemId);
      if (!orderItem) return badRequest("One of the selected items does not belong to this order");
      if (seen.has(orderItemId)) return badRequest("Duplicate item in return request");
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > orderItem.quantity) {
        return badRequest(`Return quantity for ${orderItem.name} must be between 1 and ${orderItem.quantity}`);
      }
      seen.add(orderItemId);
      const amount = orderItem.price * quantity; // paise (unit price already includes the variant delta)
      refundAmount += amount;
      lines.push({ orderItemId, quantity, amount, variantId: orderItem.variantId ?? "" });
    }

    // ---- Create return + audit trail (transaction; re-check duplicates inside) ----
    const created = await db.$transaction(async (tx) => {
      const duplicate = await tx.returnRequest.findFirst({
        where: { orderId: order.id, status: { notIn: [...NON_BLOCKING_RETURN_STATUSES] } },
        select: { id: true },
      });
      if (duplicate) throw new Error("DUPLICATE_RETURN");

      const ret = await tx.returnRequest.create({
        data: {
          orderId: order.id,
          userId: user.id,
          status: "REQUESTED",
          reason,
          comment,
          refundMode: "ORIGINAL",
          refundAmount,
          items: { create: lines },
          events: { create: { status: "REQUESTED", note: "Return requested by customer", createdBy: "customer" } },
        },
        include: returnInclude,
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "RETURN",
          value: "REQUESTED",
          note: `Return requested for ${lines.length} item(s)`,
          createdBy: user.email,
        },
      });
      return ret;
    }).catch((error: unknown) => {
      if (error instanceof Error && error.message === "DUPLICATE_RETURN") return null;
      throw error;
    });
    if (!created) return badRequest("A return request already exists for this order");

    // ---- Customer notification + email (fire-and-forget) ----
    notifyUser({
      userId: user.id,
      type: "RETURN",
      title: "Return request received",
      body: `We've received your return request for order ${order.orderNumber}. Refund amount: ${formatINR(refundAmount)}.`,
      link: "/orders",
    });
    const origin = req.headers.get("origin") || req.nextUrl.origin;
    sendEmail({
      to: user.email,
      subject: `Return request received for order ${order.orderNumber}`,
      html: `
        <p>Hi ${user.name}, we've received your return request for order <strong>${order.orderNumber}</strong>.</p>
        <p>Reason: <strong>${reason.replaceAll("_", " ").toLowerCase()}</strong></p>
        <p>Items being returned:</p>
        <ul style="margin:0;padding-left:20px;">${created.items
          .map((it) => `<li>${it.orderItem.name}${it.orderItem.variantLabel ? ` (${it.orderItem.variantLabel})` : ""} × ${it.quantity}</li>`)
          .join("")}</ul>
        <p>Refund amount: <strong>${formatINR(refundAmount)}</strong> to your original payment method after pickup and inspection.</p>
        ${emailButton(`${origin}/#/orders`, "View my orders")}
      `,
    }).catch(() => null);

    return json({ return: serializeReturn(created) }, 201);
  } catch (error) {
    return serverError(error);
  }
}
