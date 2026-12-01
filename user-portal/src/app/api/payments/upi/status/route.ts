import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, serverError, unauthorized, isValidId } from "@/lib/api-helpers";
import { getSessionUser } from "@/lib/auth";
import { fetchUpiGatewayStatus } from "@/lib/upi-gateway";
import { applyUpiPaymentState } from "../webhook/shared";

/**
 * GET /api/payments/upi/status?orderId=<shoperic order id>
 * Customer-facing poll: asks the gateway for the live order status and, when
 * the gateway reports paid, applies the same state transition the webhook
 * applies (idempotent — whichever arrives first wins, the other no-ops).
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) return unauthorized();

    const orderId = req.nextUrl.searchParams.get("orderId") ?? "";
    if (!orderId || !isValidId(orderId)) return badRequest("orderId is required");

    const order = await db.order.findFirst({
      where: { id: orderId, userId: user.id },
      select: {
        id: true, orderNumber: true, total: true, paymentStatus: true, status: true,
        upiOrderId: true,
      },
    });
    if (!order) return notFound("Order not found");

    if (!order.upiOrderId) {
      return json({ paymentStatus: order.paymentStatus, gatewayStatus: null, order: { id: order.id, paymentStatus: order.paymentStatus, status: order.status } });
    }

    const settings = await db.siteSetting.findUnique({
      where: { id: "singleton" },
      select: { upiGatewayUrl: true, upiGatewayApiKey: true, upiGatewayApiSecret: true, upiGatewayWebhookSecret: true },
    });
    if (!settings?.upiGatewayApiKey || !settings?.upiGatewayApiSecret) {
      return badRequest("UPI gateway is not configured");
    }

    let gatewayStatus: string;
    try {
      gatewayStatus = (await fetchUpiGatewayStatus(settings, order.upiOrderId)).status;
    } catch (err) {
      return badRequest(err instanceof Error ? err.message : "Could not reach the UPI gateway");
    }

    // Reconcile: when the gateway says paid, mirror it locally (no-op if the
    // webhook already did). Expired/failed only apply while still PENDING.
    const updated = await applyUpiPaymentState({
      order: { id: order.id, paymentStatus: order.paymentStatus, status: order.status },
      event:
        gatewayStatus === "paid" ? "order.paid"
        : ["expired", "failed", "timeout"].includes(gatewayStatus) ? "order.expired"
        : gatewayStatus === "under_review" ? "order.under_review"
        : null,
      upiOrderId: order.upiOrderId,
      note: "Status poll by customer",
    });

    return json({
      paymentStatus: updated?.paymentStatus ?? order.paymentStatus,
      status: updated?.status ?? order.status,
      gatewayStatus,
      order: { id: order.id, orderNumber: order.orderNumber, total: order.total },
    });
  } catch (error) {
    return serverError(error);
  }
}
