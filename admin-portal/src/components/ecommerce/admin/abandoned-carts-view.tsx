"use client";

import { Fragment, useEffect, useState } from "react";
import { BellRing, ChevronDown, Clock, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/client-api";
import { formatDate, formatINR } from "@/lib/format";

type StaleItem = {
  id: string;
  productId: string;
  name: string;
  slug: string;
  image: string;
  variantLabel: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  updatedAt: string;
};

type StaleCart = {
  userId: string;
  name: string;
  email: string;
  itemCount: number;
  totalValue: number;
  lastActiveAt: string;
  daysStale: number;
  items: StaleItem[];
};

type ListResponse = { staleDays: number; carts: StaleCart[] };

function daysLabel(days: number): string {
  if (days <= 0) return "today";
  return `${days} day${days === 1 ? "" : "s"}`;
}

export function AdminAbandonedCartsView() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const [reminding, setReminding] = useState<string | null>(null);

  function load() {
    api<ListResponse>("/admin/abandoned-carts").then(setData).catch(() => setData({ staleDays: 7, carts: [] }));
  }
  useEffect(() => { load(); }, []);

  function toggle(userId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  async function sendReminder(cart: StaleCart) {
    setReminding(cart.userId);
    try {
      const res = await api<{ ok: boolean; itemCount: number; total: number }>("/admin/abandoned-carts/reminder", {
        method: "POST",
        body: JSON.stringify({ userId: cart.userId }),
      });
      // Optimistic UI: mark as sent for this session (button stays disabled)
      setSentTo((prev) => new Set(prev).add(cart.userId));
      toast.success(`Reminder sent to ${cart.email} (${res.itemCount} items, ${formatINR(res.total)})`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send reminder");
    } finally {
      setReminding(null);
    }
  }

  const carts = data?.carts ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Abandoned Carts</h1>
        {data && <span className="text-sm text-muted-foreground">({carts.length} customer{carts.length === 1 ? "" : "s"})</span>}
        <p className="hidden text-sm text-muted-foreground sm:block">
          Carts untouched for more than {data?.staleDays ?? 7} days, by value
        </p>
      </div>

      {!data ? (
        <Card><CardContent className="space-y-2 p-4">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
        </CardContent></Card>
      ) : carts.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center justify-center gap-2 p-12 text-center text-muted-foreground">
          <ShoppingCart className="h-10 w-10 opacity-40" />
          <p>No abandoned carts</p>
          <p className="text-xs">Carts stale for over {data.staleDays} days will appear here for recovery.</p>
        </CardContent></Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden md:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="w-20 text-center">Items</TableHead>
                    <TableHead className="w-28 text-right">Cart value</TableHead>
                    <TableHead className="w-28">Stale for</TableHead>
                    <TableHead className="w-36">Last activity</TableHead>
                    <TableHead className="w-60 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {carts.map((cart) => (
                    <Fragment key={cart.userId}>
                      <TableRow className="cursor-pointer" onClick={() => toggle(cart.userId)}>
                        <TableCell>
                          <p className="text-sm font-medium leading-tight">{cart.name}</p>
                          <p className="text-xs text-muted-foreground">{cart.email}</p>
                        </TableCell>
                        <TableCell className="text-center text-sm">{cart.itemCount}</TableCell>
                        <TableCell className="text-right text-sm font-semibold">{formatINR(cart.totalValue)}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            <Clock className="h-3 w-3" /> {daysLabel(cart.daysStale)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{formatDate(cart.lastActiveAt)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant={sentTo.has(cart.userId) ? "secondary" : "default"}
                              disabled={sentTo.has(cart.userId) || reminding === cart.userId}
                              onClick={(e) => { e.stopPropagation(); sendReminder(cart); }}
                            >
                              {reminding === cart.userId
                                ? "Sending…"
                                : sentTo.has(cart.userId)
                                  ? "Reminder sent"
                                  : <><BellRing className="h-3.5 w-3.5" /> Send reminder</>}
                            </Button>
                            <Button
                              size="icon" variant="ghost" className="h-8 w-8"
                              aria-label={expanded.has(cart.userId) ? "Collapse items" : "Expand items"}
                              aria-expanded={expanded.has(cart.userId)}
                              onClick={(e) => { e.stopPropagation(); toggle(cart.userId); }}
                            >
                              <ChevronDown className={expanded.has(cart.userId) ? "h-4 w-4 rotate-180 transition-transform" : "h-4 w-4 transition-transform"} />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {expanded.has(cart.userId) && (
                        <TableRow className="bg-muted/40 hover:bg-muted/40">
                          <TableCell colSpan={6}>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {cart.items.map((item) => (
                                <div key={item.id} className="flex items-center gap-2.5 rounded-lg border bg-background p-2">
                                  {item.image
                                    ? <img src={item.image} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                                    : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted"><ShoppingCart className="h-4 w-4 text-muted-foreground" /></div>}
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium leading-tight">{item.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {item.variantLabel ? `${item.variantLabel} · ` : ""}×{item.quantity} @ {formatINR(item.unitPrice)}
                                    </p>
                                  </div>
                                  <p className="shrink-0 text-sm font-semibold">{formatINR(item.lineTotal)}</p>
                                </div>
                              ))}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {carts.map((cart) => (
              <Card key={cart.userId}>
                <CardContent className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-tight">{cart.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{cart.email}</p>
                    </div>
                    <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      <Clock className="h-3 w-3" /> {daysLabel(cart.daysStale)}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-semibold">{formatINR(cart.totalValue)}</span>
                    <span className="text-muted-foreground">· {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"}</span>
                  </div>
                  <Button
                    size="sm"
                    variant={sentTo.has(cart.userId) ? "secondary" : "default"}
                    className="w-full gap-1.5"
                    disabled={sentTo.has(cart.userId) || reminding === cart.userId}
                    onClick={() => sendReminder(cart)}
                  >
                    {reminding === cart.userId
                      ? "Sending…"
                      : sentTo.has(cart.userId)
                        ? "Reminder sent"
                        : <><BellRing className="h-3.5 w-3.5" /> Send reminder</>}
                  </Button>
                  <button
                    className="flex w-full items-center justify-center gap-1 text-xs text-muted-foreground"
                    onClick={() => toggle(cart.userId)}
                    aria-expanded={expanded.has(cart.userId)}
                  >
                    <ChevronDown className={expanded.has(cart.userId) ? "h-3.5 w-3.5 rotate-180 transition-transform" : "h-3.5 w-3.5 transition-transform"} />
                    {expanded.has(cart.userId) ? "Hide items" : `${cart.items.length} line item${cart.items.length === 1 ? "" : "s"}`}
                  </button>
                  {expanded.has(cart.userId) && (
                    <div className="space-y-2">
                      {cart.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-2.5 rounded-lg border p-2">
                          {item.image
                            ? <img src={item.image} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                            : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted"><ShoppingCart className="h-4 w-4 text-muted-foreground" /></div>}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium leading-tight">{item.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.variantLabel ? `${item.variantLabel} · ` : ""}×{item.quantity} @ {formatINR(item.unitPrice)}
                            </p>
                          </div>
                          <p className="shrink-0 text-sm font-semibold">{formatINR(item.lineTotal)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
