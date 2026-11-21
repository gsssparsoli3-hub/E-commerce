"use client";

import { useEffect, useState } from "react";
import {
  IndianRupee, Loader2, Package, PackageOpen, ShoppingCart, TrendingUp, Users,
} from "lucide-react";
import { toast } from "sonner";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "../shared/status-badge";
import { api } from "@/lib/client-api";
import { formatINR, formatDateTime } from "@/lib/format";
import { useRouterStore } from "@/stores/router";
import type { AdminStats } from "@/types";

type RecentOrder = {
  id: string; orderNumber: string; total: number; paymentStatus: string;
  paymentMethod: string; status: string; createdAt: string; itemCount: number; customer: string;
};

type LowStockProduct = {
  id: string; name: string; slug: string; sku: string;
  stock: number; lowStockThreshold: number; image: string;
};

type LowStockResponse = { products: LowStockProduct[]; pagination: { total: number } };

/**
 * Inline restock control shared by the dashboard low-stock panel and the
 * products table stock badges. Saves an ABSOLUTE stock quantity via
 * PATCH /api/admin/products/<id> (same semantics as the product form).
 */
export function RestockPopover({
  product,
  onDone,
  children,
}: {
  product: { id: string; name: string; stock: number };
  onDone: () => void;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    setOpen(false);
    setQty("");
    setBusy(false);
  }

  async function save() {
    const value = Math.round(Number(qty));
    if (qty.trim() === "" || !Number.isFinite(value) || value < 0) {
      toast.error("Enter a valid stock quantity");
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ stock: value }),
      });
      toast.success(`Stock set to ${value}`, { description: product.name });
      close();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update stock");
      setBusy(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        {children ? (
          <button type="button" className="inline-flex cursor-pointer" aria-label={`Restock ${product.name}`}>
            {children}
          </button>
        ) : (
          <Button variant="outline" size="sm">Restock</Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-64" align="end">
        <div className="space-y-3">
          <div className="space-y-0.5">
            <p className="line-clamp-1 text-sm font-semibold">{product.name}</p>
            <p className="text-xs text-muted-foreground">Currently {product.stock} in stock.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`restock-${product.id}`} className="text-xs">New stock quantity</Label>
            <Input
              id={`restock-${product.id}`}
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="e.g. 25"
            />
            <p className="text-[11px] text-muted-foreground">Sets stock to this exact amount, not a delta.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={close} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={busy}>
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Update stock
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function DashboardView() {
  const [data, setData] = useState<{ stats: AdminStats; recentOrders: RecentOrder[] } | null>(null);
  const [lowStock, setLowStock] = useState<LowStockResponse | null>(null);
  const [lowStockError, setLowStockError] = useState(false);
  const navigate = useRouterStore((s) => s.navigate);

  function loadLowStock() {
    setLowStockError(false);
    api<LowStockResponse>("/admin/products?lowStock=1&limit=10")
      .then(setLowStock)
      .catch(() => {
        setLowStock(null);
        setLowStockError(true);
      });
  }

  useEffect(() => {
    api<{ stats: AdminStats; recentOrders: RecentOrder[] }>("/admin/stats")
      .then(setData)
      .catch(() => null);
    loadLowStock();
  }, []);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  const { stats, recentOrders } = data;
  const cards = [
    { title: "Total Revenue", value: formatINR(stats.revenue), icon: IndianRupee, hint: "from paid orders", trend: "up" },
    { title: "Orders", value: String(stats.orderCount), icon: ShoppingCart, hint: `${stats.pendingOrders} awaiting action`, trend: "up" },
    { title: "Customers", value: String(stats.customerCount), icon: Users, hint: "registered shoppers", trend: "flat" },
    { title: "Products", value: String(stats.productCount), icon: Package, hint: "in catalog", trend: "flat" },
  ];

  return (
    <div className="space-y-6">
      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((c) => (
          <Card key={c.title}>
            <CardContent className="flex items-start justify-between p-5">
              <div>
                <p className="text-sm font-medium text-muted-foreground">{c.title}</p>
                <p className="mt-1 text-2xl font-extrabold tracking-tight">{c.value}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{c.hint}</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                <c.icon className="h-5 w-5 text-primary" />
              </div>
            </CardContent>
          </Card>
        ))}
        {/* Low stock summary — jumps to the products list for the full picture */}
        <Card
          role="button"
          tabIndex={0}
          aria-label={`Low stock items — ${lowStock ? lowStock.pagination.total : "loading"}. Open products.`}
          onClick={() => navigate("/admin/products")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              navigate("/admin/products");
            }
          }}
          className="cursor-pointer transition-colors hover:border-amber-400/60 hover:bg-amber-50/40 focus-visible:border-ring dark:hover:border-amber-700 dark:hover:bg-amber-950/20"
        >
          <CardContent className="flex items-start justify-between p-5">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Low stock items</p>
              <p className="mt-1 text-2xl font-extrabold tracking-tight text-amber-600 dark:text-amber-400">
                {lowStock ? String(lowStock.pagination.total) : "…"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">at or below threshold</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15">
              <PackageOpen className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Chart + status */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" /> Sales — last 14 days
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.salesSeries} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    stroke="var(--muted-foreground)"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => (v >= 100000 ? `₹${Math.round(v / 100000)}L` : v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                  />
                  <Tooltip
                    formatter={(value: number | string, name: string) =>
                      name === "total" ? [formatINR(Number(value)), "Revenue"] : [value, "Orders"]
                    }
                    contentStyle={{ borderRadius: 12, border: "1px solid var(--border)", background: "var(--popover)", color: "var(--popover-foreground)" }}
                  />
                  <Area type="monotone" dataKey="total" stroke="var(--primary)" strokeWidth={2.5} fill="url(#salesFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Orders by status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {stats.statusBreakdown.length === 0 ? (
                <p className="text-sm text-muted-foreground">No orders yet.</p>
              ) : (
                stats.statusBreakdown.map((s) => {
                  const pct = stats.orderCount ? Math.round((s.count / stats.orderCount) * 100) : 0;
                  return (
                    <div key={s.status} className="flex items-center gap-2 text-sm">
                      <StatusBadge status={s.status} className="w-24 justify-center" />
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-8 text-right font-semibold">{s.count}</span>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Low stock panel — ACTIVE products at or below their own threshold */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <PackageOpen className="h-4 w-4 text-amber-500" /> Low stock
                {lowStock && lowStock.pagination.total > lowStock.products.length && (
                  <span className="ml-auto shrink-0 text-xs font-medium text-muted-foreground">
                    {lowStock.pagination.total} total
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {lowStockError ? (
                <p className="text-sm text-muted-foreground">Could not load low stock items. Refresh to retry.</p>
              ) : !lowStock ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
                </div>
              ) : lowStock.products.length === 0 ? (
                <p className="text-sm text-muted-foreground">All products are well stocked.</p>
              ) : (
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {lowStock.products.map((p) => (
                    <div key={p.id} className="flex items-center gap-2.5 rounded-lg border p-2">
                      <img
                        src={p.image || "/brand/logo.png"}
                        alt=""
                        loading="lazy"
                        className="h-9 w-9 shrink-0 rounded-md border object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-sm font-medium">{p.name}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {p.sku} · alert at ≤ {p.lowStockThreshold}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {p.stock === 0 ? (
                          <Badge variant="secondary" className="bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">
                            Out of stock
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            {p.stock} left
                          </Badge>
                        )}
                        <RestockPopover product={p} onDone={loadLowStock} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent orders */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Orders</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-125 text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">Order</th>
                  <th className="pb-2 pr-4 font-medium">Customer</th>
                  <th className="pb-2 pr-4 font-medium">Items</th>
                  <th className="pb-2 pr-4 font-medium">Payment</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 pr-4 font-medium">Date</th>
                  <th className="pb-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      No orders yet — they&apos;ll appear here as customers place them.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => (
                    <tr key={o.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-4 font-semibold">{o.orderNumber}</td>
                      <td className="py-2.5 pr-4">{o.customer || "—"}</td>
                      <td className="py-2.5 pr-4 text-muted-foreground">{o.itemCount}</td>
                      <td className="py-2.5 pr-4"><StatusBadge status={o.paymentStatus} /></td>
                      <td className="py-2.5 pr-4"><StatusBadge status={o.status} /></td>
                      <td className="py-2.5 pr-4 text-xs text-muted-foreground">{formatDateTime(o.createdAt)}</td>
                      <td className="py-2.5 text-right font-bold">{formatINR(o.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
