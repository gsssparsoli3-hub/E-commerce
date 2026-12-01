"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, ExternalLink, Loader2, QrCode, RefreshCw, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "../shared/empty-state";
import { useAuthStore } from "@/stores/auth";
import { useRouterStore } from "@/stores/router";
import { api } from "@/lib/client-api";
import { useDocumentTitle } from "@/hooks/use-document-title";
import type { Order } from "@/types";
import { formatINR } from "@/lib/format";

/**
 * UPI payment view (#/upi-pay/<orderId>) — the self-hosted UPI gateway flow:
 *  - opens the hosted checkout (dynamic QR) in a new tab, or the upi:// deep
 *    link directly on devices
 *  - polls /api/payments/upi/status every 6s (also mirrors the webhook's state
 *    transition server-side, whichever arrives first wins)
 *  - auto-redirects to /orders the moment paymentStatus becomes PAID
 */
export function UpiPaymentView({ orderId }: { orderId: string }) {
  const navigate = useRouterStore((s) => s.navigate);
  const user = useAuthStore((s) => s.user);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useDocumentTitle("Complete UPI Payment");

  useEffect(() => {
    if (!user) return;
    api<{ order: Order }>(`/orders/${orderId}`)
      .then((r) => setOrder(r.order))
      .catch(() => toast.error("Could not load the order"))
      .finally(() => setLoading(false));
  }, [orderId, user]);

  // Poll gateway status until paid/failed (or component unmounts)
  useEffect(() => {
    if (!order || done) return;
    if (order.paymentStatus === "PAID") {
      setDone(true);
      return;
    }
    if (order.paymentStatus === "FAILED") return;

    const poll = async () => {
      try {
        const r = await api<{ paymentStatus: string; gatewayStatus: string }>(
          `/payments/upi/status?orderId=${orderId}`
        );
        if (r.paymentStatus === "PAID") {
          setDone(true);
          toast.success("UPI payment received!", { description: `Order ${order.orderNumber} confirmed` });
          setTimeout(() => navigate("/orders"), 1600);
        } else if (r.paymentStatus === "FAILED") {
          setOrder((o) => (o ? { ...o, paymentStatus: "FAILED" } : o));
        }
      } catch {
        // transient poll failures are fine — the next tick retries
      }
    };

    timerRef.current = setInterval(poll, 6000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [order, done, orderId, navigate]);

  async function checkNow() {
    setChecking(true);
    try {
      const r = await api<{ paymentStatus: string; gatewayStatus: string }>(
        `/payments/upi/status?orderId=${orderId}`
      );
      if (r.paymentStatus === "PAID") {
        setDone(true);
        toast.success("UPI payment received!", { description: `Order ${order?.orderNumber} confirmed` });
        setTimeout(() => navigate("/orders"), 1600);
      } else if (r.paymentStatus === "FAILED") {
        setOrder((o) => (o ? { ...o, paymentStatus: "FAILED" } : o));
        toast.error("Payment window expired");
      } else {
        toast.info("Payment not received yet", {
          description: `Gateway status: ${r.gatewayStatus}. We keep checking automatically.`,
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not check status");
    } finally {
      setChecking(false);
    }
  }

  function openHosted() {
    if (order?.upiPayUrl) window.open(order.upiPayUrl, "_blank", "noopener");
  }
  function openIntent() {
    if (order?.upiIntentUrl) window.location.href = order.upiIntentUrl;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <EmptyState
          icon={Smartphone}
          title="Sign in to continue"
          description="Sign in to complete your UPI payment."
          actionLabel="Sign in"
          onAction={() => navigate("/")}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Loading order">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <EmptyState
          icon={QrCode}
          title="Order not found"
          description="We couldn't find that order on your account."
          actionLabel="My orders"
          onAction={() => navigate("/orders")}
        />
      </div>
    );
  }

  const paid = done || order.paymentStatus === "PAID";
  const failed = order.paymentStatus === "FAILED";
  const amount = formatINR(order.total);

  return (
    <div className="mx-auto max-w-xl px-3 py-5 sm:px-6 sm:py-8">
      <h1 className="mb-1 text-2xl font-extrabold tracking-tight">Complete your UPI payment</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Order <span className="font-semibold text-foreground">{order.orderNumber}</span> · {amount}
      </p>

      <Card className="border-2">
        <CardContent className="space-y-5 p-5 sm:p-6">
          {paid ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="h-14 w-14 text-emerald-600" aria-hidden />
              <p className="text-lg font-bold">Payment received</p>
              <p className="text-sm text-muted-foreground">
                Order {order.orderNumber} is confirmed. Taking you to your orders…
              </p>
              <Button onClick={() => navigate("/orders")} className="mt-2 w-full sm:w-auto">
                Go to my orders
              </Button>
            </div>
          ) : failed ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <Clock className="h-12 w-12 text-destructive" aria-hidden />
              <p className="text-lg font-bold">Payment window expired</p>
              <p className="text-sm text-muted-foreground">
                We didn&apos;t receive the UPI payment in time. If you already paid, it will be verified
                automatically and your order will be confirmed — or contact support with your UPI
                reference (UTR).
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button variant="outline" onClick={checkNow} disabled={checking}>
                  <RefreshCw className="h-4 w-4" /> Check again
                </Button>
                <Button variant="outline" onClick={() => navigate("/orders")}>
                  Go to my orders
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Smartphone className="h-5 w-5 text-primary" aria-hidden /> Scan &amp; pay with any UPI app
                </div>
                <Badge variant="outline" className="gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                  </span>
                  Waiting for payment
                </Badge>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Button size="lg" onClick={openHosted} className="h-12 text-base">
                  <QrCode className="h-5 w-5" /> Show QR / Pay page
                </Button>
                <Button size="lg" variant="outline" onClick={openIntent} className="h-12 text-base">
                  <ExternalLink className="h-5 w-5" /> Open UPI app
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                &quot;Show QR&quot; opens the payment page with a dynamic QR — scan it from GPay, PhonePe, Paytm,
                BHIM or any bank UPI app. On a phone, &quot;Open UPI app&quot; launches your UPI app with the
                amount pre-filled. This page confirms automatically once the payment arrives.
              </p>

              <div className="rounded-xl border bg-muted/40 p-4">
                <p className="mb-2 text-xs font-semibold text-muted-foreground">Order summary</p>
                {order.items.slice(0, 4).map((it) => (
                  <p key={it.id} className="text-sm">
                    {it.name}
                    {it.variantLabel ? ` (${it.variantLabel})` : ""} × {it.quantity}
                  </p>
                ))}
                {order.items.length > 4 && (
                  <p className="text-sm text-muted-foreground">+ {order.items.length - 4} more items</p>
                )}
                <p className="mt-2 border-t pt-2 text-sm font-bold">
                  Total to pay: {amount}
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Checking every 6 seconds…
                </p>
                <Button variant="secondary" onClick={checkNow} disabled={checking}>
                  <RefreshCw className={checking ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                  Check status now
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
