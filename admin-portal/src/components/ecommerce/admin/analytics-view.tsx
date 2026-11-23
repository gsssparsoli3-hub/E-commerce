"use client";

import { useEffect, useState } from "react";
import {
  Activity, AlertTriangle, BarChart3, RotateCw, ShoppingCart, Tag, TrendingUp, Trophy, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/client-api";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types (mirrors GET /api/admin/analytics)
// ---------------------------------------------------------------------------
type AnalyticsResponse = {
  days: number;
  revenueByDay: { date: string; revenue: number; orders: number }[];
  ordersByDay: { date: string; orders: number }[];
  topProducts: { name: string; units: number; revenue: number }[];
  categorySplit: { category: string; revenue: number; orders: number }[];
  paymentSplit: { method: string; orders: number; revenue: number }[];
  statusSplit: { status: string; orders: number }[];
};

// ---------------------------------------------------------------------------
// Theme-safe palette — warm brand tones that read well on light AND dark cards
// (grids/axes/tooltips use the theme CSS vars instead, so they adapt).
// ---------------------------------------------------------------------------
const ORANGE = "#ea580c"; // brand
const AMBER = "#f59e0b";
const EMERALD = "#10b981";
const ROSE = "#f43f5e";
const SLATE = "#94a3b8";

const PAYMENT_COLORS: Record<string, string> = { COD: AMBER, RAZORPAY: EMERALD };
const STATUS_COLORS: Record<string, string> = {
  PLACED: SLATE, CONFIRMED: AMBER, SHIPPED: ORANGE, DELIVERED: EMERALD, CANCELLED: ROSE,
};
const STATUS_LABELS: Record<string, string> = {
  PLACED: "Placed", CONFIRMED: "Confirmed", SHIPPED: "Shipped", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};
const PAYMENT_LABELS: Record<string, string> = { COD: "COD", RAZORPAY: "Razorpay" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-25" -> "25 Oct" (timezone-safe: no Date parsing) */
function dayLabel(date: string): string {
  const [, m, d] = date.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

/** "2026-10-25" -> "25 Oct 2026" */
function fullDayLabel(date: string): string {
  const [y, m, d] = date.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** Compact ₹ axis label from a paise value (e.g. 299900 -> ₹3k, 12345000 -> ₹1L) */
function compactINR(paise: number): string {
  const rupees = paise / 100;
  if (rupees >= 10000000) return `₹${Math.round(rupees / 10000000)}Cr`;
  if (rupees >= 100000) return `₹${Math.round(rupees / 100000)}L`;
  if (rupees >= 1000) return `₹${Math.round(rupees / 1000)}k`;
  return `₹${Math.round(rupees)}`;
}

/**
 * Nice round axis ticks (in the chart's unit) covering 0..maxValue — avoids
 * recharts' raw evenly-spaced ticks which compactINR would round awkwardly
 * (e.g. ₹2k, ₹3k, ₹5k). Steps are 1/2/2.5/5 × 10^n.
 */
function niceTicks(maxValue: number, targetCount = 4): number[] {
  if (maxValue <= 0) return [0];
  const rough = maxValue / targetCount;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((c) => c >= rough) ?? 10 * pow;
  // always end on a tick >= maxValue so the tallest point is never clipped
  const count = Math.ceil(maxValue / step);
  const ticks: number[] = [];
  for (let i = 0; i <= count; i++) ticks.push(Math.round(i * step));
  return ticks;
}

const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  fontSize: 12,
};

// ---------------------------------------------------------------------------
// Analytics section — period toggle (7/30/90d) + charts. Mounted on the
// dashboard below the stat cards.
// ---------------------------------------------------------------------------
export function AnalyticsSection() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true); // first load (skeletons)
  const [refreshing, setRefreshing] = useState(false); // period change (keep charts)
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (data) setRefreshing(true);
    else setLoading(true);
    api<AnalyticsResponse>(`/admin/analytics?days=${days}`)
      .then((res) => { if (!cancelled) { setData(res); setError(false); } })
      .catch(() => {
        if (cancelled) return;
        if (data) toast.error("Could not refresh analytics");
        else setError(true);
      })
      .finally(() => { if (!cancelled) { setLoading(false); setRefreshing(false); } });
    return () => { cancelled = true; };
  }, [days, reloadKey]);

  // -- initial loading skeleton ------------------------------------------------
  if (loading && !data) {
    return (
      <section className="space-y-4" aria-busy="true" aria-label="Analytics loading">
        <div className="flex justify-end">
          <Skeleton className="h-8 w-52 rounded-lg" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-80 rounded-xl" />)}
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
        </div>
      </section>
    );
  }

  // -- hard error (never loaded) -----------------------------------------------
  if (error && !data) {
    return (
      <section aria-label="Analytics">
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>
            <div>
              <p className="font-semibold">Could not load analytics</p>
              <p className="text-sm text-muted-foreground">Something went wrong while fetching chart data.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              <RotateCw className="h-4 w-4" /> Retry
            </Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  if (!data) return null;

  // -- derived data -------------------------------------------------------------
  const revenueData = data.revenueByDay;
  const ordersData = data.ordersByDay;
  const totalRevenue = data.revenueByDay.reduce((s, d) => s + d.revenue, 0);
  const totalOrders = data.ordersByDay.reduce((s, d) => s + d.orders, 0);
  const maxDayRevenue = data.revenueByDay.reduce((m, d) => Math.max(m, d.revenue), 0);
  // fallback ticks keep the y-scale non-degenerate (and the chart drawable)
  // when the period has no revenue at all
  const revenueTicks = maxDayRevenue > 0 ? niceTicks(maxDayRevenue) : [0, 50000, 100000];
  const ordersByMethod = data.paymentSplit.reduce((s, p) => s + p.orders, 0);
  const allStatusOrders = data.statusSplit.reduce((s, s2) => s + s2.orders, 0);
  const period = `Last ${days} days`;

  return (
    <section className="space-y-4" aria-label={`Store analytics — last ${days} days`}>
      {/* Section header + period toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <BarChart3 className="h-5 w-5 text-primary" /> Analytics
          </h2>
          <p className="text-xs text-muted-foreground">Revenue, orders and product trends</p>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={String(days)}
          onValueChange={(v) => { if (v) setDays(Number(v)); }}
          aria-label="Analytics period"
          disabled={refreshing}
        >
          <ToggleGroupItem value="7">7 days</ToggleGroupItem>
          <ToggleGroupItem value="30">30 days</ToggleGroupItem>
          <ToggleGroupItem value="90">90 days</ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className={cn("space-y-4 transition-opacity", refreshing && "opacity-60")}>
        {/* Two big charts */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Revenue trend */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" /> Revenue trend
              </CardTitle>
              <CardDescription>{period} · paid orders</CardDescription>
              <CardAction className="text-sm font-extrabold">{formatINR(totalRevenue)}</CardAction>
            </CardHeader>
            <CardContent>
              <div className="relative h-64 sm:h-72" role="img" aria-label={`Revenue by day, ${period.toLowerCase()}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueData} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="analyticsRevenueFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={ORANGE} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={ORANGE} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11 }}
                      stroke="var(--muted-foreground)"
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                      minTickGap={28}
                      tickFormatter={dayLabel}
                    />
                    <YAxis
                      width={48}
                      ticks={revenueTicks}
                      domain={[0, revenueTicks[revenueTicks.length - 1]]}
                      tick={{ fontSize: 11 }}
                      stroke="var(--muted-foreground)"
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={compactINR}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(label: string) => fullDayLabel(label)}
                      formatter={(value: number | string) => [formatINR(Number(value)), "Revenue"]}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke={ORANGE}
                      strokeWidth={2.5}
                      fill="url(#analyticsRevenueFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
                {totalRevenue === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <p className="rounded-lg border bg-background/80 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm">
                      No revenue in this period yet
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Orders per day */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShoppingCart className="h-4 w-4 text-primary" /> Orders per day
              </CardTitle>
              <CardDescription>{period} · excluding cancelled</CardDescription>
              <CardAction className="text-sm font-extrabold">{totalOrders}</CardAction>
            </CardHeader>
            <CardContent>
              <div className="relative h-64 sm:h-72" role="img" aria-label={`Orders by day, ${period.toLowerCase()}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ordersData} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11 }}
                      stroke="var(--muted-foreground)"
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                      minTickGap={28}
                      tickFormatter={dayLabel}
                    />
                    <YAxis
                      width={36}
                      allowDecimals={false}
                      tick={{ fontSize: 11 }}
                      stroke="var(--muted-foreground)"
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)" }}
                      contentStyle={tooltipStyle}
                      labelFormatter={(label: string) => fullDayLabel(label)}
                      formatter={(value: number | string) => [value, "Orders"]}
                    />
                    <Bar dataKey="orders" fill={AMBER} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
                {totalOrders === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <p className="rounded-lg border bg-background/80 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm">
                      No orders in this period yet
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Smaller widgets sharing a row */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {/* Top products */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-primary" /> Top products
              </CardTitle>
              <CardDescription>{period} · by revenue</CardDescription>
            </CardHeader>
            <CardContent>
              {data.topProducts.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No product sales in this period yet.
                </p>
              ) : (
                <TopList
                  items={data.topProducts.map((p) => ({
                    key: p.name,
                    name: p.name,
                    value: p.revenue,
                    valueLabel: formatINR(p.revenue),
                    meta: `${p.units} sold`,
                  }))}
                  color={ORANGE}
                />
              )}
            </CardContent>
          </Card>

          {/* Payment methods */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-4 w-4 text-primary" /> Payment methods
              </CardTitle>
              <CardDescription>{period} · orders vs collected</CardDescription>
            </CardHeader>
            <CardContent>
              {data.paymentSplit.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No orders in this period yet.</p>
              ) : (
                <>
                  <div className="relative mx-auto h-40" role="img" aria-label="Orders by payment method">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.paymentSplit}
                          dataKey="orders"
                          nameKey="method"
                          innerRadius="62%"
                          outerRadius="92%"
                          paddingAngle={2}
                          strokeWidth={0}
                        >
                          {data.paymentSplit.map((p) => (
                            <Cell key={p.method} fill={PAYMENT_COLORS[p.method] ?? SLATE} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value: number | string, _name: string, item: unknown) => {
                            const p = (item as { payload?: { method: string; revenue: number } } | undefined)?.payload;
                            return [
                              `${value} orders${p ? ` · ${formatINR(p.revenue)} collected` : ""}`,
                              PAYMENT_LABELS[p?.method ?? ""] ?? p?.method ?? "",
                            ];
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-extrabold">{ordersByMethod}</span>
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">orders</span>
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    {data.paymentSplit.map((p) => (
                      <div key={p.method} className="flex items-center gap-2 whitespace-nowrap text-sm">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: PAYMENT_COLORS[p.method] ?? SLATE }}
                          aria-hidden
                        />
                        <span className="min-w-0 truncate font-medium">{PAYMENT_LABELS[p.method] ?? p.method}</span>
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{p.orders} orders</span>
                        <span className="shrink-0 text-right text-xs font-semibold tabular-nums">{formatINR(p.revenue)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Order status split */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-primary" /> Order status
              </CardTitle>
              <CardDescription>{period} · all statuses</CardDescription>
            </CardHeader>
            <CardContent>
              {data.statusSplit.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No orders in this period yet.</p>
              ) : (
                <>
                  <div className="relative mx-auto h-40" role="img" aria-label="Orders by status">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.statusSplit}
                          dataKey="orders"
                          nameKey="status"
                          innerRadius="62%"
                          outerRadius="92%"
                          paddingAngle={2}
                          strokeWidth={0}
                        >
                          {data.statusSplit.map((s) => (
                            <Cell key={s.status} fill={STATUS_COLORS[s.status] ?? SLATE} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value: number | string, name: string) => [
                            `${value} orders`,
                            STATUS_LABELS[name] ?? name,
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-extrabold">{allStatusOrders}</span>
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">orders</span>
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    {data.statusSplit.map((s) => {
                      const pct = allStatusOrders ? Math.round((s.orders / allStatusOrders) * 100) : 0;
                      return (
                        <div key={s.status} className="flex items-center gap-2 whitespace-nowrap text-sm">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: STATUS_COLORS[s.status] ?? SLATE }}
                            aria-hidden
                          />
                          <span className="min-w-0 truncate font-medium">{STATUS_LABELS[s.status] ?? s.status}</span>
                          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{pct}%</span>
                          <span className="w-6 shrink-0 text-right font-semibold tabular-nums">{s.orders}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Revenue by category */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Tag className="h-4 w-4 text-primary" /> Categories
              </CardTitle>
              <CardDescription>{period} · revenue split</CardDescription>
            </CardHeader>
            <CardContent>
              {data.categorySplit.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No sales in this period yet.</p>
              ) : (
                <TopList
                  items={data.categorySplit.map((c) => ({
                    key: c.category,
                    name: c.category,
                    value: c.revenue,
                    valueLabel: formatINR(c.revenue),
                    meta: `${c.orders} order${c.orders === 1 ? "" : "s"}`,
                  }))}
                  color={EMERALD}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

/**
 * Ranked list with proportion bars — used for top products and category split.
 * Cleaner than a recharts horizontal bar chart at this size and stays
 * legible in both themes.
 */
function TopList({
  items,
  color,
}: {
  items: { key: string; name: string; value: number; valueLabel: string; meta: string }[];
  color: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={item.key} className="space-y-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate font-medium">
              <span className="mr-1 text-xs text-muted-foreground">{i + 1}.</span>
              {item.name}
            </span>
            <span className="shrink-0 text-xs font-bold">{item.valueLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max((item.value / max) * 100, 2)}%`, background: color }}
              />
            </div>
            <span className="w-16 shrink-0 text-right text-[11px] text-muted-foreground">{item.meta}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
