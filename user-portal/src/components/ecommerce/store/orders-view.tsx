"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ChevronDown, Download, ExternalLink, Loader2, Package, RotateCcw, Truck, Undo2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "../shared/empty-state";
import { QuantityStepper } from "../shared/quantity-stepper";
import { StatusBadge } from "../shared/status-badge";
import { api } from "@/lib/client-api";
import { useAuthStore } from "@/stores/auth";
import { useCartStore } from "@/stores/cart";
import { useUiStore } from "@/stores/ui";
import { useRouterStore } from "@/stores/router";
import { formatINR, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Order } from "@/types";

const TIMELINE = ["PLACED", "CONFIRMED", "SHIPPED", "DELIVERED"];
const RETURN_WINDOW_DAYS = 7;

// ---- Returns (RMA) client types, matching the /api/returns response ----
type ReturnItem = {
  id: string;
  orderItemId: string;
  quantity: number;
  amount: number;
  orderItem: { name: string; image: string; price: number; quantity: number; variantLabel: string | null };
};
type ReturnEvent = { id: string; status: string; note: string | null; createdBy: string | null; createdAt: string };
type ReturnRequest = {
  id: string;
  orderId: string;
  status: string;
  reason: string;
  comment: string | null;
  refundMode: string;
  refundAmount: number;
  adminNote: string | null;
  pickupDate: string | null;
  refundedAt: string | null;
  createdAt: string;
  order: { id: string; orderNumber: string };
  items: ReturnItem[];
  events: ReturnEvent[];
};

const REASON_OPTIONS = [
  { value: "DAMAGED", label: "Damaged or defective item" },
  { value: "WRONG_ITEM", label: "Wrong item delivered" },
  { value: "NOT_AS_DESCRIBED", label: "Not as described" },
  { value: "SIZE_ISSUE", label: "Size or fit issue" },
  { value: "QUALITY_ISSUE", label: "Quality not as expected" },
  { value: "CHANGED_MIND", label: "Changed my mind" },
  { value: "OTHER", label: "Other" },
];

const RETURN_STATUS_META: Record<string, { label: string; className: string }> = {
  REQUESTED: { label: "Return requested", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  APPROVED: { label: "Return approved", className: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  PICKUP_SCHEDULED: { label: "Pickup scheduled", className: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300" },
  PICKED_UP: { label: "Picked up", className: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300" },
  REFUND_INITIATED: { label: "Refund initiated", className: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300" },
  REFUNDED: { label: "Refunded", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  REJECTED: { label: "Return rejected", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
  CANCELLED: { label: "Return cancelled", className: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
};

const REFUND_MODE_LABEL: Record<string, string> = {
  ORIGINAL: "Original payment method",
  BANK_TRANSFER: "Bank transfer",
  UPI: "UPI",
};

function ReturnChip({ status }: { status: string }) {
  const meta = RETURN_STATUS_META[status] ?? { label: status.toLowerCase(), className: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" };
  return <Badge variant="secondary" className={cn("font-medium", meta.className)}>{meta.label}</Badge>;
}

/** Client-side 7-day window check (server enforces it authoritatively). */
function withinReturnWindow(order: Order): boolean {
  if (!order.deliveredAt) return false;
  const cutoff = new Date(order.deliveredAt);
  cutoff.setDate(cutoff.getDate() + RETURN_WINDOW_DAYS);
  return cutoff.getTime() >= Date.now();
}

export function OrdersView() {
  const navigate = useRouterStore((s) => s.navigate);
  const user = useAuthStore((s) => s.user);
  const openAuth = useUiStore((s) => s.openAuth);
  const add = useCartStore((s) => s.add);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [returns, setReturns] = useState<ReturnRequest[] | null>(null);

  // Return request dialog state
  const [returnOrder, setReturnOrder] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnComment, setReturnComment] = useState("");
  const [returnSel, setReturnSel] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  // Cancel-return confirmation
  const [cancelTarget, setCancelTarget] = useState<ReturnRequest | null>(null);

  useEffect(() => {
    if (!user) return;
    api<{ orders: Order[] }>("/orders")
      .then((r) => setOrders(r.orders))
      .catch(() => setOrders([]));
    api<{ returns: ReturnRequest[] }>("/returns")
      .then((r) => setReturns(r.returns))
      .catch(() => setReturns([]));
  }, [user]);

  // Latest return per order (list is sorted desc by createdAt)
  const returnsByOrder = new Map<string, ReturnRequest>();
  if (returns) {
    for (const ret of returns) {
      if (!returnsByOrder.has(ret.orderId)) returnsByOrder.set(ret.orderId, ret);
    }
  }

  async function cancelOrder(order: Order) {
    try {
      await api(`/orders/${order.id}`, { method: "PATCH" });
      setOrders((prev) =>
        prev!.map((o) => (o.id === order.id ? { ...o, status: "CANCELLED" } : o))
      );
      toast.success("Order cancelled", { description: order.orderNumber });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel order");
    }
  }

  // Reorder — add every item from a past order back into the cart
  async function reorder(order: Order) {
    let okCount = 0;
    for (const item of order.items) {
      const ok = await add(item.productId, item.quantity);
      if (ok) okCount++;
    }
    if (okCount === order.items.length) {
      toast.success("Added all items to cart", { description: `${okCount} items from ${order.orderNumber}` });
      navigate("/cart");
    } else if (okCount > 0) {
      toast.info(`${okCount} of ${order.items.length} items added`, { description: "Some items may be out of stock" });
      navigate("/cart");
    } else {
      toast.error("Could not add items — they may be out of stock");
    }
  }

  function downloadInvoice(order: Order) {
    window.open(`/api/orders/${order.orderNumber}/invoice`, "_blank");
  }

  // ---- Return request flow ----
  function openReturnDialog(order: Order) {
    const sel: Record<string, number> = {};
    for (const item of order.items) sel[item.id] = item.quantity; // default: full quantity
    setReturnSel(sel);
    setReturnReason("");
    setReturnComment("");
    setReturnOrder(order);
  }

  function closeReturnDialog() {
    setReturnOrder(null);
    setReturnReason("");
    setReturnComment("");
    setReturnSel({});
  }

  function toggleReturnItem(orderItemId: string, checked: boolean) {
    setReturnSel((prev) => {
      const next = { ...prev };
      if (checked) {
        if (returnOrder && next[orderItemId] === undefined) {
          next[orderItemId] = returnOrder.items.find((i) => i.id === orderItemId)?.quantity ?? 1;
        }
      } else {
        delete next[orderItemId];
      }
      return next;
    });
  }

  const refundPreview = returnOrder
    ? Object.entries(returnSel).reduce((sum, [orderItemId, qty]) => {
        const item = returnOrder.items.find((i) => i.id === orderItemId);
        return sum + (item ? item.price * qty : 0);
      }, 0)
    : 0;

  async function refreshLists() {
    const [ordersRes, returnsRes] = await Promise.all([
      api<{ orders: Order[] }>("/orders"),
      api<{ returns: ReturnRequest[] }>("/returns"),
    ]);
    setOrders(ordersRes.orders);
    setReturns(returnsRes.returns);
  }

  async function submitReturn() {
    if (!returnOrder) return;
    if (!returnReason) {
      toast.error("Please select a reason for the return");
      return;
    }
    const items = Object.entries(returnSel).map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
    if (items.length === 0) {
      toast.error("Select at least one item to return");
      return;
    }
    setSubmitting(true);
    try {
      await api("/returns", {
        method: "POST",
        body: JSON.stringify({
          orderId: returnOrder.id,
          reason: returnReason,
          comment: returnComment.trim() || undefined,
          items,
        }),
      });
      toast.success("Return request submitted", {
        description: `We'll review it and schedule a pickup for ${returnOrder.orderNumber}.`,
      });
      await refreshLists();
      closeReturnDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit return request");
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelReturn() {
    if (!cancelTarget) return;
    try {
      await api(`/returns/${cancelTarget.id}`, { method: "PATCH", body: JSON.stringify({ action: "cancel" }) });
      toast.success("Return request cancelled");
      const res = await api<{ returns: ReturnRequest[] }>("/returns");
      setReturns(res.returns);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel return request");
    } finally {
      setCancelTarget(null);
    }
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <EmptyState
          icon={Package}
          title="Sign in to view your orders"
          description="Track all your orders in one place."
          actionLabel="Sign in"
          onAction={() => openAuth("login")}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-3 py-5 sm:px-6 sm:py-8">
      <h1 className="mb-6 text-2xl font-extrabold tracking-tight">My Orders</h1>

      {orders === null ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No orders yet"
          description="When you place orders they'll show up here."
          actionLabel="Start shopping"
          onAction={() => navigate("/shop")}
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isOpen = expanded === order.id;
            const timelineIdx = TIMELINE.indexOf(order.status);
            // Latest return for this order + eligibility flags
            const orderReturn = returnsByOrder.get(order.id) ?? null;
            const activeReturn =
              orderReturn && orderReturn.status !== "CANCELLED" && orderReturn.status !== "REJECTED" ? orderReturn : null;
            const canRequestReturn = returns !== null && !activeReturn && withinReturnWindow(order);
            return (
              <div key={order.id} className="overflow-hidden rounded-xl border bg-card">
                {/* Header */}
                <button
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left hover:bg-muted/40"
                  onClick={() => setExpanded(isOpen ? null : order.id)}
                  aria-expanded={isOpen}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{order.orderNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(order.createdAt)} · {order.items.length} item{order.items.length > 1 ? "s" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={order.paymentMethod} />
                    <StatusBadge status={order.paymentStatus} />
                    <StatusBadge status={order.status} />
                    <span className="text-sm font-bold">{formatINR(order.total)}</span>
                    <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t bg-muted/20 p-4">
                    {/* Timeline */}
                    {order.status !== "CANCELLED" ? (
                      <div className="mb-4 flex items-center" aria-label="Order progress">
                        {TIMELINE.map((step, i) => (
                          <div key={step} className="flex flex-1 items-center last:flex-none">
                            <div className="flex flex-col items-center">
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold ${
                                  i <= timelineIdx ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {i + 1}
                              </span>
                              <span className={`mt-1 text-[10px] font-medium ${i <= timelineIdx ? "text-primary" : "text-muted-foreground"}`}>
                                {step}
                              </span>
                            </div>
                            {i < TIMELINE.length - 1 && (
                              <div className={`mx-1 mb-4 h-0.5 flex-1 ${i < timelineIdx ? "bg-primary" : "bg-muted"}`} />
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mb-4 rounded-lg bg-red-50 p-2 text-center text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                        This order was cancelled {order.paymentStatus === "REFUNDED" && "— refund initiated to your payment method"}
                      </p>
                    )}

                    {/* Items */}
                    <div className="space-y-2.5">
                      {order.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-3">
                          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md">
                            <Image src={item.image} alt="" fill sizes="48px" className="object-cover" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-1 text-sm font-medium">{item.name}</p>
                            {item.variantLabel && (
                              <p className="text-xs font-semibold text-primary">{item.variantLabel}</p>
                            )}
                            <p className="text-xs text-muted-foreground">Qty {item.quantity}</p>
                          </div>
                          <span className="text-sm font-semibold">{formatINR(item.price * item.quantity)}</span>
                        </div>
                      ))}
                    </div>

                    {/* Address + totals */}
                    <div className="mt-4 grid gap-3 text-xs text-muted-foreground sm:grid-cols-2">
                      {order.address && (
                        <div>
                          <p className="font-semibold text-foreground">Delivery address</p>
                          <p>{order.address.fullName}, {order.address.line1}{order.address.line2 ? `, ${order.address.line2}` : ""}, {order.address.city}, {order.address.state} — {order.address.pincode}</p>
                        </div>
                      )}
                      <div className="space-y-0.5">
                        <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(order.subtotal)}</span></div>
                        {order.discount > 0 && <div className="flex justify-between"><span>Coupon ({order.couponCode})</span><span>−{formatINR(order.discount)}</span></div>}
                        <div className="flex justify-between"><span>Shipping</span><span>{order.shipping === 0 ? "FREE" : formatINR(order.shipping)}</span></div>
                        <div className="flex justify-between font-bold text-foreground"><span>Total</span><span>{formatINR(order.total)}</span></div>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => reorder(order)}>
                        <RotateCcw className="h-4 w-4" /> Reorder
                      </Button>
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadInvoice(order)}>
                        <Download className="h-4 w-4" /> Invoice
                      </Button>
                      {(order.status === "PLACED" || order.status === "CONFIRMED") && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => cancelOrder(order)}
                        >
                          <XCircle className="h-4 w-4" /> Cancel
                        </Button>
                      )}
                      {order.status === "DELIVERED" && canRequestReturn && (
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => openReturnDialog(order)}>
                          <RotateCcw className="h-4 w-4" /> Return / Exchange
                        </Button>
                      )}
                      {order.status === "DELIVERED" && activeReturn && <ReturnChip status={activeReturn.status} />}
                      {order.status === "DELIVERED" && !activeReturn && orderReturn?.status === "REJECTED" && (
                        <ReturnChip status="REJECTED" />
                      )}
                    </div>

                    {/* Tracking link for shipped / out-for-delivery orders */}
                    {(order.status === "SHIPPED" || order.status === "DELIVERED") && order.trackingNumber && (
                      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
                        <Truck className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold">
                            {order.courierName ? `Shipped via ${order.courierName}` : "Shipped"}
                            <span className="ml-1 font-mono text-muted-foreground">· {order.trackingNumber}</span>
                          </p>
                          {order.shippedAt && (
                            <p className="text-[11px] text-muted-foreground">Dispatched {formatDateTime(order.shippedAt)}</p>
                          )}
                        </div>
                        {order.trackingUrl && (
                          <a
                            href={order.trackingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                          >
                            <ExternalLink className="h-3 w-3" /> Track
                          </a>
                        )}
                      </div>
                    )}

                    {/* Return / refund status detail */}
                    {orderReturn && (
                      <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Undo2 className="h-4 w-4 shrink-0 text-primary" />
                            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Return status</p>
                          </div>
                          <ReturnChip status={orderReturn.status} />
                        </div>

                        <div className="mt-2.5 space-y-1 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Refund amount</span>
                            <span className="font-bold">{formatINR(orderReturn.refundAmount)}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Reason</span>
                            <span className="font-medium">{REASON_OPTIONS.find((r) => r.value === orderReturn.reason)?.label ?? orderReturn.reason}</span>
                          </div>
                          {orderReturn.pickupDate && (
                            <div className="flex justify-between gap-2">
                              <span className="text-muted-foreground">Pickup date</span>
                              <span className="font-medium">{formatDateTime(orderReturn.pickupDate)}</span>
                            </div>
                          )}
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Refund mode</span>
                            <span className="font-medium">{REFUND_MODE_LABEL[orderReturn.refundMode] ?? orderReturn.refundMode}</span>
                          </div>
                        </div>

                        <div className="mt-3 space-y-2">
                          {orderReturn.items.map((it) => (
                            <div key={it.id} className="flex items-center gap-2.5">
                              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-md">
                                <Image src={it.orderItem.image} alt="" fill sizes="36px" className="object-cover" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="line-clamp-1 text-xs font-medium">{it.orderItem.name}</p>
                                {it.orderItem.variantLabel && (
                                  <p className="text-[10px] font-semibold text-primary">{it.orderItem.variantLabel}</p>
                                )}
                                <p className="text-[11px] text-muted-foreground">Returning qty {it.quantity}</p>
                              </div>
                              <span className="text-xs font-semibold">{formatINR(it.amount)}</span>
                            </div>
                          ))}
                        </div>

                        {orderReturn.comment && (
                          <p className="mt-2.5 rounded-lg bg-muted/60 p-2 text-xs text-muted-foreground">
                            &ldquo;{orderReturn.comment}&rdquo;
                          </p>
                        )}
                        {orderReturn.adminNote && (
                          <p className="mt-2 rounded-lg bg-muted/60 p-2 text-xs text-muted-foreground">
                            Store note: {orderReturn.adminNote}
                          </p>
                        )}

                        {orderReturn.events.length > 0 && (
                          <div className="mt-3 space-y-1.5 border-t pt-2.5">
                            {orderReturn.events.map((ev) => (
                              <div key={ev.id} className="flex items-baseline justify-between gap-2 text-[11px]">
                                <span className="font-medium">{RETURN_STATUS_META[ev.status]?.label ?? ev.status}</span>
                                <span className="shrink-0 text-muted-foreground">{formatDateTime(ev.createdAt)}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {orderReturn.status === "REQUESTED" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="mt-2 w-full gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setCancelTarget(orderReturn)}
                          >
                            <XCircle className="h-4 w-4" /> Cancel request
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Return request dialog */}
      <Dialog open={returnOrder !== null} onOpenChange={(open) => !open && closeReturnDialog()}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Return / Exchange</DialogTitle>
            <DialogDescription>
              Order {returnOrder?.orderNumber} — eligible items can be returned within {RETURN_WINDOW_DAYS} days of delivery.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Reason for return</Label>
              <Select value={returnReason} onValueChange={setReturnReason}>
                <SelectTrigger className="w-full" aria-label="Reason for return">
                  <SelectValue placeholder="Select a reason" />
                </SelectTrigger>
                <SelectContent>
                  {REASON_OPTIONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="return-comment">Additional details (optional)</Label>
              <Textarea
                id="return-comment"
                rows={3}
                maxLength={500}
                value={returnComment}
                onChange={(e) => setReturnComment(e.target.value)}
                placeholder="Anything else we should know?"
              />
            </div>

            <div className="space-y-2">
              <Label>Items to return</Label>
              {returnOrder?.items.map((item) => {
                const qty = returnSel[item.id];
                return (
                  <div key={item.id} className="flex items-center gap-3 rounded-lg border p-2.5">
                    <Checkbox
                      checked={qty !== undefined}
                      onCheckedChange={(checked) => toggleReturnItem(item.id, checked === true)}
                      aria-label={`Select ${item.name} for return`}
                    />
                    <img src={item.image} alt="" className="h-11 w-11 rounded-md object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-sm font-medium">{item.name}</p>
                      {item.variantLabel && (
                        <p className="text-[11px] font-semibold text-primary">{item.variantLabel}</p>
                      )}
                      <p className="text-xs text-muted-foreground">{formatINR(item.price)} each · ordered {item.quantity}</p>
                    </div>
                    {qty !== undefined && (
                      <QuantityStepper
                        size="sm"
                        value={qty}
                        max={item.quantity}
                        onChange={(v) => setReturnSel((prev) => ({ ...prev, [item.id]: v }))}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-primary/20 bg-primary/5 p-3">
              <span className="text-sm font-medium">Refund amount</span>
              <span className="text-base font-extrabold text-primary" aria-live="polite">{formatINR(refundPreview)}</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeReturnDialog} disabled={submitting}>Cancel</Button>
            <Button onClick={submitReturn} disabled={submitting || refundPreview === 0}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              Submit request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel return confirmation */}
      <AlertDialog open={cancelTarget !== null} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this return request?</AlertDialogTitle>
            <AlertDialogDescription>
              Your return request for order {cancelTarget?.order.orderNumber} will be withdrawn. You can
              request a new return later if the order is still within the return window.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep request</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault(); // keep the dialog open until the API call finishes
                cancelReturn();
              }}
            >
              Cancel request
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
