"use client";

import { useEffect, useState } from "react";
import { Ban, Eye, Mail, MapPin, Package, Search, ShieldCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "../shared/status-badge";
import { Pagination } from "../shared/pagination";
import { api } from "@/lib/client-api";
import { formatDate, formatDateTime, formatINR } from "@/lib/format";
import { useRouterStore } from "@/stores/router";
import type { AdminUser } from "@/types";

type ListResponse = { users: AdminUser[]; pagination: { page: number; pages: number; total: number } };

type CustomerOrder = {
  id: string;
  orderNumber: string;
  createdAt: string;
  total: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  itemCount: number;
};

type CustomerAddress = {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
};

type CustomerDetail = {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: string;
    status: string;
    avatar: string | null;
    createdAt: string;
  };
  stats: {
    totalOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    lifetimeValue: number;
    avgOrderValue: number;
    firstOrderAt: string | null;
    lastOrderAt: string | null;
  };
  orders: CustomerOrder[];
  addresses: CustomerAddress[];
};

export function AdminUsersView() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<AdminUser | null>(null);

  function load() {
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (search) params.set("search", search);
    api<ListResponse>(`/admin/users?${params}`).then(setData).catch(() => null);
  }

  // Debounced server-side search
  useEffect(() => {
    const t = setTimeout(() => { setPage(1); load(); }, search ? 350 : 0);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { load(); }, [page]);

  async function toggleBlock(user: Pick<AdminUser, "id" | "name" | "status">) {
    try {
      await api(`/admin/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: user.status === "ACTIVE" ? "BLOCKED" : "ACTIVE" }),
      });
      toast.success(user.status === "ACTIVE" ? `${user.name} blocked` : `${user.name} unblocked`);
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed");
    }
  }

  const users = data?.users ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Customers</h1>
        {data && <span className="text-sm text-muted-foreground">({data.pagination.total} registered)</span>}
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or phone…" className="pl-9" />
      </div>

      <Card>
        <CardContent className="p-0">
          {!data ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-125 text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="p-3 font-medium">Customer</th>
                    <th className="p-3 font-medium">Phone</th>
                    <th className="p-3 font-medium">Orders</th>
                    <th className="p-3 font-medium">Lifetime value</th>
                    <th className="p-3 font-medium">Joined</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                            {u.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="font-medium">{u.name}</p>
                            <p className="text-xs text-muted-foreground">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-muted-foreground">{u.phone ?? "—"}</td>
                      <td className="p-3 font-semibold">{u.orderCount}</td>
                      <td className="p-3 font-semibold">{formatINR(u.totalSpent)}</td>
                      <td className="p-3 text-muted-foreground">{formatDate(u.createdAt)}</td>
                      <td className="p-3"><StatusBadge status={u.status} /></td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setViewing(u)}
                            aria-label={`View customer ${u.name}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant={u.status === "ACTIVE" ? "outline" : "secondary"}
                            className="h-8 gap-1.5 text-xs"
                            onClick={() => toggleBlock(u)}
                          >
                            {u.status === "ACTIVE" ? (
                              <><Ban className="h-3.5 w-3.5 text-destructive" /> Block</>
                            ) : (
                              <><Undo2 className="h-3.5 w-3.5" /> Unblock</>
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No customers found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && <Pagination page={data.pagination.page} pages={data.pagination.pages} onChange={setPage} />}

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" />
        Blocked users cannot sign in. Admin accounts are managed separately and not listed here.
      </p>

      {/* Customer 360 drawer */}
      {viewing && (
        <CustomerDrawer
          user={viewing}
          onClose={() => setViewing(null)}
          onTableRefresh={load}
        />
      )}
    </div>
  );
}

/** Right-side Customer 360 drawer: profile, stats, recent orders and addresses. */
function CustomerDrawer({
  user,
  onClose,
  onTableRefresh,
}: {
  user: AdminUser;
  onClose: () => void;
  onTableRefresh: () => void;
}) {
  const navigate = useRouterStore((s) => s.navigate);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    api<CustomerDetail>(`/admin/users/${user.id}`)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (cancelled) return;
        toast.error("Could not load customer details");
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  // Fallback to the list row while the detail is loading
  const current = detail?.user ?? user;

  async function toggleBlock() {
    const next = current.status === "ACTIVE" ? "BLOCKED" : "ACTIVE";
    setBusy(true);
    try {
      await api(`/admin/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      toast.success(next === "BLOCKED" ? `${current.name} blocked` : `${current.name} unblocked`);
      const fresh = await api<CustomerDetail>(`/admin/users/${user.id}`).catch(() => null);
      if (fresh) setDetail(fresh);
      onTableRefresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  function goToOrders() {
    onClose();
    navigate("/admin/orders");
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-xl">
        {/* Header */}
        <SheetHeader className="flex-row items-start gap-3 border-b pr-12">
          {detail?.user.avatar ? (
            <img src={detail.user.avatar} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
              {current.name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <SheetTitle className="text-base leading-tight">{current.name}</SheetTitle>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{current.email}</p>
            {current.phone && <p className="text-xs text-muted-foreground">{current.phone}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={current.status} />
              <Badge variant="outline" className="text-[11px]">
                {current.role === "ADMIN" ? "Admin" : "Customer"}
              </Badge>
              <span className="text-[11px] text-muted-foreground">Joined {formatDate(current.createdAt)}</span>
            </div>
          </div>
        </SheetHeader>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
          {/* Stats */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Overview</h3>
            {detail ? (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <StatCard label="Total orders" value={String(detail.stats.totalOrders)} />
                  <StatCard label="Lifetime value" value={formatINR(detail.stats.lifetimeValue)} />
                  <StatCard label="Avg order value" value={formatINR(detail.stats.avgOrderValue)} />
                  <StatCard label="Delivered" value={String(detail.stats.deliveredOrders)} />
                  <StatCard label="Cancelled" value={String(detail.stats.cancelledOrders)} />
                </div>
                {(detail.stats.firstOrderAt || detail.stats.lastOrderAt) && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    First order {detail.stats.firstOrderAt ? formatDate(detail.stats.firstOrderAt) : "—"}
                    {" · "}
                    Last order {detail.stats.lastOrderAt ? formatDate(detail.stats.lastOrderAt) : "—"}
                  </p>
                )}
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-[74px] rounded-lg" />
                ))}
              </div>
            )}
          </section>

          {/* Recent orders */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Package className="h-4 w-4 text-muted-foreground" /> Recent orders
              </h3>
              {detail && detail.orders.length > 0 && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={goToOrders}>
                  View all
                </Button>
              )}
            </div>
            {detail ? (
              detail.orders.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No orders yet.
                </p>
              ) : (
                <div className="overflow-hidden rounded-lg border">
                  {detail.orders.map((o) => (
                    <button
                      key={o.id}
                      onClick={goToOrders}
                      className="flex w-full items-center gap-3 border-b p-3 text-left transition-colors last:border-0 hover:bg-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-xs font-semibold">{o.orderNumber}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {formatDateTime(o.createdAt)} · {o.paymentMethod} · {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold">{formatINR(o.total)}</span>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <StatusBadge status={o.status} />
                        <StatusBadge status={o.paymentStatus} />
                      </div>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-lg" />
                ))}
              </div>
            )}
          </section>

          {/* Addresses */}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <MapPin className="h-4 w-4 text-muted-foreground" /> Saved addresses
            </h3>
            {detail ? (
              detail.addresses.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No saved addresses.
                </p>
              ) : (
                <div className="space-y-2">
                  {detail.addresses.map((a) => (
                    <div key={a.id} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">{a.fullName}</p>
                        {a.isDefault && (
                          <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Default
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} — {a.pincode}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{a.phone}</p>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="space-y-2">
                {Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-lg" />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer actions */}
        <SheetFooter className="mt-auto gap-2 border-t bg-background p-4">
          <div className="flex w-full gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
              disabled={busy}
              onClick={() => void toggleBlock()}
            >
              {current.status === "ACTIVE" ? (
                <><Ban className="h-4 w-4 text-destructive" /> Block customer</>
              ) : (
                <><Undo2 className="h-4 w-4" /> Unblock customer</>
              )}
            </Button>
            <Button variant="outline" size="sm" className="flex-1 gap-1.5" asChild>
              <a href={`mailto:${current.email}`}>
                <Mail className="h-4 w-4" /> Email customer
              </a>
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-bold">{value}</p>
    </div>
  );
}
