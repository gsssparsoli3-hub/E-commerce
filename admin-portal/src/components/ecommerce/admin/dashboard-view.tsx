"use client";

import { useEffect, useState } from "react";
import {
  IndianRupee, Package, PackageOpen, ShoppingCart, Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "../shared/status-badge";
import { AnalyticsSection } from "./analytics-view";
import { RestockPopover } from "./restock-popover";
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

// Restock popover now lives in ./restock-popover (variant-aware). Re-exported
// here so existing importers keep working.
export { RestockPopover } from "./restock-popover";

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

      {/* Analytics — revenue / orders trends + product, payment & status splits */}
      <AnalyticsSection />

      {/* Recent orders + low stock panel */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Recent orders */}
        <Card className="lg:col-span-2">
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
  );
}
