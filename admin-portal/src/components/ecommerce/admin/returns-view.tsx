"use client";

import { useEffect, useState } from "react";
import {
  CalendarClock, CheckCircle2, ChevronRight, CircleDollarSign, Loader2,
  PackageOpen, Search, Truck, Undo2, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "../shared/status-badge";
import { Pagination } from "../shared/pagination";
import { api } from "@/lib/client-api";
import { formatINR, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

// ---- Types matching /api/admin/returns ----
type AdminReturnItem = {
  id: string;
  orderItemId: string;
  quantity: number;
  amount: number;
  orderItem: { name: string; image: string; price: number; quantity: number; variantId: string; variantLabel: string | null };
};
type AdminReturnEvent = { id: string; status: string; note: string | null; createdBy: string | null; createdAt: string };
type AdminReturn = {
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
  updatedAt: string;
  user: { id: string; name: string; email: string };
  order: { id: string; orderNumber: string; paymentMethod: string; paymentStatus: string };
  items: AdminReturnItem[];
  events: AdminReturnEvent[];
};
type ListResponse = { returns: AdminReturn[]; total: number; page: number; pageCount: number; counts: Record<string, number> };

const RETURN_STATUSES = [
  "REQUESTED", "APPROVED", "PICKUP_SCHEDULED", "PICKED_UP",
  "REFUND_INITIATED", "REFUNDED", "REJECTED", "CANCELLED",
] as const;

const STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Requested",
  APPROVED: "Approved",
  PICKUP_SCHEDULED: "Pickup scheduled",
  PICKED_UP: "Picked up",
  REFUND_INITIATED: "Refund initiated",
  REFUNDED: "Refunded",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

const STATUS_STYLES: Record<string, string> = {
  REQUESTED: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  APPROVED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  PICKUP_SCHEDULED: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  PICKED_UP: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  REFUND_INITIATED: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  REFUNDED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  REJECTED: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  CANCELLED: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

const REASON_LABEL: Record<string, string> = {
  DAMAGED: "Damaged or defective item",
  WRONG_ITEM: "Wrong item delivered",
  NOT_AS_DESCRIBED: "Not as described",
  SIZE_ISSUE: "Size or fit issue",
  QUALITY_ISSUE: "Quality not as expected",
  CHANGED_MIND: "Changed my mind",
  OTHER: "Other",
};

const REFUND_MODE_LABEL: Record<string, string> = {
  ORIGINAL: "Original payment method",
  BANK_TRANSFER: "Bank transfer",
  UPI: "UPI",
};

function ReturnStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="secondary" className={cn("font-medium", STATUS_STYLES[status] ?? STATUS_STYLES.CANCELLED)}>
      {STATUS_LABEL[status] ?? status.toLowerCase()}
    </Badge>
  );
}

export function AdminReturnsView() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminReturn | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Dialog state (reject / schedule pickup / refund)
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [pickupOpen, setPickupOpen] = useState(false);
  const [pickupDate, setPickupDate] = useState("");
  const [refundOpen, setRefundOpen] = useState(false);
  const [restock, setRestock] = useState(true);

  const today = new Date().toISOString().slice(0, 10);

  function load() {
    const params = new URLSearchParams({ page: String(page), limit: "15" });
    if (search) params.set("q", search);
    if (status !== "all") params.set("status", status);
    api<ListResponse>(`/admin/returns?${params}`).then(setData).catch(() => setData(null));
  }

  useEffect(() => { load(); }, [page, search, status]);

  function openReturn(ret: AdminReturn) {
    setSelected(ret);
    setRejectNote("");
    setPickupDate("");
    setRestock(true);
    setRejectOpen(false);
    setPickupOpen(false);
    setRefundOpen(false);
  }

  async function act(action: string, extra?: Record<string, unknown>, successMsg?: string) {
    if (!selected) return;
    setBusy(action);
    try {
      const res = await api<{ return: AdminReturn }>(`/admin/returns/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, ...extra }),
      });
      setSelected(res.return);
      setRejectOpen(false);
      setPickupOpen(false);
      setRefundOpen(false);
      toast.success(successMsg ?? `Return marked ${STATUS_LABEL[res.return.status]?.toLowerCase() ?? res.return.status.toLowerCase()}`);
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  const counts = data?.counts ?? {};
  const filtered = status !== "all" || search.trim() !== "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Returns</h1>
        <p className="text-sm text-muted-foreground">
          Review return requests, schedule pickups and process refunds.
        </p>
      </div>

      {/* Status filter chips + search */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={() => { setStatus("all"); setPage(1); }}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
            status === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-background text-muted-foreground hover:bg-muted"
          )}
        >
          All {data?.total ?? 0}
        </button>
        {RETURN_STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => { setStatus(s); setPage(1); }}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
              status === s
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-background text-muted-foreground hover:bg-muted"
            )}
          >
            {STATUS_LABEL[s]} {counts[s] ?? 0}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search order no. or customer email…"
          className="pl-9"
          aria-label="Search returns"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {!data ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-13" />)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-180 text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="p-3 font-medium">Return</th>
                    <th className="p-3 font-medium">Order</th>
                    <th className="p-3 font-medium">Customer</th>
                    <th className="p-3 font-medium">Items</th>
                    <th className="p-3 font-medium">Refund</th>
                    <th className="p-3 font-medium">Reason</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium">Created</th>
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.returns.map((ret) => (
                    <tr
                      key={ret.id}
                      className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                      onClick={() => openReturn(ret)}
                    >
                      <td className="p-3 font-mono text-xs font-semibold">{ret.id.slice(0, 8)}</td>
                      <td className="p-3 font-semibold">{ret.order.orderNumber}</td>
                      <td className="p-3">
                        <p>{ret.user.name}</p>
                        <p className="text-xs text-muted-foreground">{ret.user.email}</p>
                      </td>
                      <td className="max-w-52 p-3">
                        <p className="truncate">{ret.items[0]?.orderItem.name ?? "—"}{ret.items[0]?.orderItem.variantLabel ? ` (${ret.items[0].orderItem.variantLabel})` : ""}</p>
                        {ret.items.length > 1 && (
                          <p className="text-xs text-muted-foreground">+{ret.items.length - 1} more</p>
                        )}
                      </td>
                      <td className="p-3 font-bold">{formatINR(ret.refundAmount)}</td>
                      <td className="max-w-44 p-3">
                        <p className="truncate text-xs">{REASON_LABEL[ret.reason] ?? ret.reason}</p>
                      </td>
                      <td className="p-3"><ReturnStatusBadge status={ret.status} /></td>
                      <td className="p-3 text-xs text-muted-foreground">{formatDateTime(ret.createdAt)}</td>
                      <td className="p-3"><ChevronRight className="h-4 w-4 text-muted-foreground" /></td>
                    </tr>
                  ))}
                  {data.returns.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-muted-foreground">
                        {filtered ? "No returns match your filters." : "No return requests yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && data.pageCount > 1 && (
        <Pagination page={data.page} pages={data.pageCount} onChange={setPage} />
      )}

      {/* Detail sheet */}
      <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetTitle className="mb-4">Return {selected?.id.slice(0, 8)}</SheetTitle>
          {selected && (
            <div className="space-y-5 text-sm">
              {/* Badges + meta */}
              <div className="flex flex-wrap gap-2">
                <ReturnStatusBadge status={selected.status} />
                <StatusBadge status={selected.order.paymentMethod} />
                <StatusBadge status={selected.order.paymentStatus} />
              </div>
              <div className="text-xs text-muted-foreground">
                Order <span className="font-semibold text-foreground">{selected.order.orderNumber}</span>
                <> · </>
                Requested {formatDateTime(selected.createdAt)}
              </div>
              <div className="text-xs text-muted-foreground">
                Customer <span className="font-semibold text-foreground">{selected.user.name}</span> ({selected.user.email})
              </div>

              {/* Reason + customer comment + admin note */}
              <div className="space-y-2 rounded-xl border p-4">
                <div className="flex items-center gap-2">
                  <Undo2 className="h-4 w-4 text-primary" />
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Reason</p>
                </div>
                <p className="font-medium">{REASON_LABEL[selected.reason] ?? selected.reason}</p>
                {selected.comment && (
                  <p className="rounded-lg bg-muted/60 p-2 text-xs text-muted-foreground">&ldquo;{selected.comment}&rdquo;</p>
                )}
                {selected.adminNote && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                    Store note: {selected.adminNote}
                  </p>
                )}
              </div>

              {/* Items being returned */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Items returned</p>
                <div className="space-y-2.5">
                  {selected.items.map((item) => (
                    <div key={item.id} className="flex items-center gap-3">
                      <img src={item.orderItem.image} alt="" className="h-11 w-11 rounded-md object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 font-medium">{item.orderItem.name}</p>
                        {item.orderItem.variantLabel && (
                          <p className="text-xs font-semibold text-primary">{item.orderItem.variantLabel}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Returning {item.quantity} of {item.orderItem.quantity} · {formatINR(item.orderItem.price)} each
                        </p>
                      </div>
                      <span className="font-semibold">{formatINR(item.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Refund summary */}
              <div className="space-y-1 rounded-xl border p-4">
                <div className="flex items-center gap-2">
                  <CircleDollarSign className="h-4 w-4 text-primary" />
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Refund</p>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Refund amount</span>
                  <span className="font-bold">{formatINR(selected.refundAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Refund mode</span>
                  <span className="font-medium">{REFUND_MODE_LABEL[selected.refundMode] ?? selected.refundMode}</span>
                </div>
                {selected.pickupDate && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Pickup date</span>
                    <span className="font-medium">{formatDateTime(selected.pickupDate)}</span>
                  </div>
                )}
                {selected.refundedAt && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Refunded on</span>
                    <span className="font-medium">{formatDateTime(selected.refundedAt)}</span>
                  </div>
                )}
              </div>

              {/* Context-aware actions (matching allowed transitions) */}
              {(selected.status === "REQUESTED" || selected.status === "APPROVED" ||
                selected.status === "PICKUP_SCHEDULED" || selected.status === "PICKED_UP" ||
                selected.status === "REFUND_INITIATED") && (
                <div className="space-y-2">
                  {selected.status === "REQUESTED" && (
                    <Button
                      className="w-full gap-2"
                      disabled={busy !== null}
                      onClick={() => act("approve", undefined, "Return approved — customer notified")}
                    >
                      {busy === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Approve Return
                    </Button>
                  )}
                  {selected.status === "APPROVED" && (
                    <Button className="w-full gap-2" disabled={busy !== null} onClick={() => setPickupOpen(true)}>
                      {busy === "schedule_pickup" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                      Schedule Pickup
                    </Button>
                  )}
                  {selected.status === "PICKUP_SCHEDULED" && (
                    <Button
                      className="w-full gap-2"
                      disabled={busy !== null}
                      onClick={() => act("pickup", undefined, "Package marked as picked up")}
                    >
                      {busy === "pickup" ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageOpen className="h-4 w-4" />}
                      Mark Picked Up
                    </Button>
                  )}
                  {selected.status === "PICKED_UP" && (
                    <>
                      <Button
                        className="w-full gap-2"
                        disabled={busy !== null}
                        onClick={() => act("initiate_refund", undefined, "Refund initiated — customer notified")}
                      >
                        {busy === "initiate_refund" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDollarSign className="h-4 w-4" />}
                        Initiate Refund
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full gap-2"
                        disabled={busy !== null}
                        onClick={() => setRefundOpen(true)}
                      >
                        {busy === "refund" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                        Mark Refunded
                      </Button>
                    </>
                  )}
                  {selected.status === "REFUND_INITIATED" && (
                    <Button className="w-full gap-2" disabled={busy !== null} onClick={() => setRefundOpen(true)}>
                      {busy === "refund" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Mark Refunded
                    </Button>
                  )}
                  {(selected.status === "REQUESTED" || selected.status === "APPROVED") && (
                    <>
                      <Button
                        variant="outline"
                        className="w-full gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={busy !== null}
                        onClick={() => setRejectOpen(true)}
                      >
                        {busy === "reject" ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                        Reject Return
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full gap-2"
                        disabled={busy !== null}
                        onClick={() => act("cancel", undefined, "Return request cancelled")}
                      >
                        {busy === "cancel" ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                        Cancel Return
                      </Button>
                    </>
                  )}
                </div>
              )}

              {/* Audit timeline */}
              {selected.events.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Activity log</p>
                  <div className="space-y-2.5">
                    {selected.events.map((ev) => (
                      <div key={ev.id} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span className="h-2 w-2 rounded-full bg-primary" />
                          <span className="w-px flex-1 bg-border" />
                        </div>
                        <div className="pb-1">
                          <p className="text-xs font-semibold">{STATUS_LABEL[ev.status] ?? ev.status}</p>
                          {ev.note && <p className="text-xs text-muted-foreground">{ev.note}</p>}
                          <p className="text-[10px] text-muted-foreground">
                            {formatDateTime(ev.createdAt)} · {ev.createdBy ?? "system"}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Reject dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject this return?</DialogTitle>
            <DialogDescription>
              The customer will be notified that their return request for order {selected?.order.orderNumber} was rejected.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-note">Reason for rejection (shared with the customer)</Label>
            <Textarea
              id="reject-note"
              rows={3}
              maxLength={500}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="e.g. Item is outside the return policy window"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)} disabled={busy !== null}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={busy !== null}
              onClick={() => act("reject", { note: rejectNote.trim() || undefined }, "Return rejected — customer notified")}
            >
              {busy === "reject" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Reject return
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule pickup dialog */}
      <Dialog open={pickupOpen} onOpenChange={setPickupOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule pickup</DialogTitle>
            <DialogDescription>
              Choose the date the courier will collect the return for order {selected?.order.orderNumber}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pickup-date">Pickup date</Label>
            <Input
              id="pickup-date"
              type="date"
              min={today}
              value={pickupDate}
              onChange={(e) => setPickupDate(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPickupOpen(false)} disabled={busy !== null}>Cancel</Button>
            <Button
              disabled={busy !== null || !pickupDate}
              onClick={() => act("schedule_pickup", { pickupDate }, "Pickup scheduled — customer notified")}
            >
              {busy === "schedule_pickup" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              <CalendarClock className="mr-1 h-4 w-4" />
              Schedule pickup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Refund dialog */}
      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark refund complete</DialogTitle>
            <DialogDescription>
              Confirm that {selected ? formatINR(selected.refundAmount) : ""} has been refunded to the customer
              for order {selected?.order.orderNumber}.
            </DialogDescription>
          </DialogHeader>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-3" htmlFor="restock-items">
            <Checkbox id="restock-items" checked={restock} onCheckedChange={(v) => setRestock(v === true)} />
            <span className="text-sm font-medium">Restock returned items</span>
            <span className="text-xs text-muted-foreground">— add returned units back to inventory</span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundOpen(false)} disabled={busy !== null}>Cancel</Button>
            <Button
              disabled={busy !== null}
              onClick={() => act("refund", { restock }, "Refund processed — customer notified")}
            >
              {busy === "refund" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Mark refunded
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
