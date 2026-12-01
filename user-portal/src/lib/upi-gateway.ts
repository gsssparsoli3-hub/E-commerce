/**
 * Client for the self-hosted "UPI Gateway" (github.com/mynkdev-21/upi-gateway —
 * multi-merchant UPI payment gateway with dynamic QR, auto-verification and
 * timestamped HMAC-SHA256 signed webhooks).
 *
 * Auth: X-Api-Key + X-Api-Secret headers on every call.
 * Amount: the gateway expects RUPEES (number, 2 decimals) — Shoperic stores
 * paise, so callers pass paise and we convert here.
 */

export type UpiGatewaySettings = {
  upiGatewayUrl: string | null;
  upiGatewayApiKey: string | null;
  upiGatewayApiSecret: string | null;
};

export type UpiGatewayOrder = {
  orderId: string; // gateway order id (ORD...)
  paymentUrl: string; // hosted checkout (QR)
  upiIntent: string; // upi://pay?... deep link
  expiresAt: string | null;
};

export class UpiGatewayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpiGatewayError";
  }
}

const FETCH_TIMEOUT_MS = 8_000;

function gatewayBase(settings: UpiGatewaySettings): string {
  const base = (settings.upiGatewayUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) throw new UpiGatewayError("UPI gateway URL is not configured or invalid");
  return base;
}

function authHeaders(settings: UpiGatewaySettings): Record<string, string> {
  if (!settings.upiGatewayApiKey || !settings.upiGatewayApiSecret) {
    throw new UpiGatewayError("UPI gateway API credentials are not configured");
  }
  return {
    "X-Api-Key": settings.upiGatewayApiKey,
    "X-Api-Secret": settings.upiGatewayApiSecret,
    "Content-Type": "application/json",
  };
}

/** POST /api/v1/orders — create a gateway payment order for `amountPaise`. */
export async function createUpiGatewayOrder(
  settings: UpiGatewaySettings,
  amountPaise: number,
  clientOrderId: string,
): Promise<UpiGatewayOrder> {
  const base = gatewayBase(settings);
  const amount = Math.round(amountPaise) / 100; // paise → rupees

  const res = await fetch(`${base}/api/v1/orders`, {
    method: "POST",
    headers: authHeaders(settings),
    body: JSON.stringify({ amount, client_order_id: clientOrderId }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new UpiGatewayError(`UPI gateway rejected the order (${res.status}) ${detail.slice(0, 160)}`);
  }

  const body = (await res.json()) as {
    success?: boolean;
    data?: { order_id?: string; payment_url?: string; upi_intent?: string; expires_at?: string };
  };
  const d = body.data ?? {};
  if (!body.success || !d.order_id || !d.payment_url || !d.upi_intent) {
    throw new UpiGatewayError("UPI gateway returned an incomplete order response");
  }
  return { orderId: d.order_id, paymentUrl: d.payment_url, upiIntent: d.upi_intent, expiresAt: d.expires_at ?? null };
}

/** GET /api/v1/orders/{id} — live gateway status (pending | paid | expired | …). */
export async function fetchUpiGatewayStatus(
  settings: UpiGatewaySettings,
  upiOrderId: string,
): Promise<{ status: string; environment?: string }> {
  const base = gatewayBase(settings);
  const res = await fetch(`${base}/api/v1/orders/${encodeURIComponent(upiOrderId)}`, {
    headers: authHeaders(settings),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new UpiGatewayError(`UPI gateway status lookup failed (${res.status})`);
  const body = (await res.json()) as { data?: { status?: string; environment?: string } };
  return { status: body.data?.status ?? "unknown", environment: body.data?.environment };
}
