import { NextRequest } from "next/server";
import crypto from "crypto";
import { db } from "@/lib/db";
import { json, serverError } from "@/lib/api-helpers";
import { applyUpiPaymentState } from "./shared";

/**
 * POST /api/payments/upi/webhook — receives events from the self-hosted UPI
 * Gateway (github.com/mynkdev-21/upi-gateway).
 *
 * Verification (per the gateway's spec):
 *  - X-Signature: "t=<unix-seconds>,v1=<hex-hmac>" — HMAC-SHA256 over
 *    "<t>.<raw body>" with the merchant "webhook signing secret".
 *  - Timestamps older than 5 minutes are rejected.
 *  - Delivery is AT LEAST once and possibly out of order: the event_id is
 *    inserted into WebhookEvent under a unique constraint BEFORE any effect
 *    is applied, so replays are recognized as already-processed.
 *
 * The order is matched by the gateway order id (upiOrderId) or the
 * client_order_id (our orderNumber). Unmatched/unknown events are acked with
 * 200 so the gateway doesn't retry forever; effects are only applied for
 * order.paid / order.expired / order.under_review (+ sandbox equivalents).
 */
export async function POST(req: NextRequest) {
  try {
    const raw = await req.text();

    // ---- Signature verification (timing-safe, 5-minute freshness window) ----
    const settings = await db.siteSetting.findUnique({
      where: { id: "singleton" },
      select: { upiGatewayWebhookSecret: true },
    });
    const secret = settings?.upiGatewayWebhookSecret ?? "";

    const header = req.headers.get("x-signature") ?? "";
    const m = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(header);
    if (!m || !secret) {
      return json({ error: "Invalid signature" }, 401);
    }
    const ts = Number(m[1]);
    const received = m[2];
    if (Math.abs(Date.now() / 1000 - ts) > 300) {
      return json({ error: "Signature timestamp outside the allowed window" }, 401);
    }
    const expected = crypto.createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex");
    const expBuf = Buffer.from(expected, "hex");
    const recvBuf = Buffer.from(received, "hex");
    if (expBuf.length !== recvBuf.length || !crypto.timingSafeEqual(expBuf, recvBuf)) {
      return json({ error: "Signature verification failed" }, 401);
    }

    // ---- Parse (signature was over the raw body — parse only after auth) ----
    let event: {
      event?: string;
      event_id?: string;
      event_sequence?: number;
      order_id?: string;
      client_order_id?: string;
      amount?: string | number;
      status?: string;
      environment?: string;
    };
    try {
      event = JSON.parse(raw);
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    const eventId = String(event.event_id ?? "");
    if (!eventId) return json({ error: "Missing event_id" }, 400);

    // ---- Dedup: unique-constrained insert BEFORE applying any effect ----
    try {
      await db.webhookEvent.create({ data: { eventId, source: "upi-gateway", payload: raw.slice(0, 4000) } });
    } catch {
      // Unique violation → this delivery was already processed. Ack and stop.
      return json({ ok: true, deduplicated: true });
    }

    // ---- Match the order (gateway order id first, orderNumber as fallback) ----
    const gwOrderId = String(event.order_id ?? "");
    const clientOrderId = String(event.client_order_id ?? "");
    const order = await db.order.findFirst({
      where: gwOrderId ? { upiOrderId: gwOrderId } : { orderNumber: clientOrderId },
      select: { id: true, orderNumber: true, paymentStatus: true, status: true, upiOrderId: true },
    });
    if (!order) {
      // Unknown order — ack so the gateway stops retrying (logged via payload row above)
      return json({ ok: true, unmatched: true });
    }

    const name = String(event.event ?? "");
    const mapped =
      name === "order.paid" || name === "paid" ? "order.paid"
      : ["order.expired", "order.failed", "order.timeout", "order.pending"].includes(name) ? "order.expired"
      : name === "order.under_review" ? "order.under_review"
      : null;

    if (!mapped) {
      return json({ ok: true, ignored: name || "unknown" });
    }

    await applyUpiPaymentState({
      order: { id: order.id, paymentStatus: order.paymentStatus, status: order.status },
      event: mapped,
      upiOrderId: order.upiOrderId ?? gwOrderId,
      note: "webhook",
    });

    return json({ ok: true, applied: mapped });
  } catch (error) {
    return serverError(error);
  }
}
