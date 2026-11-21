"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing, CheckCheck, Megaphone, Package, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "../shared/empty-state";
import { timeAgo, useNotificationsStore, type Notification } from "@/stores/notifications";
import { useAuthStore } from "@/stores/auth";
import { useUiStore } from "@/stores/ui";
import { useRouterStore } from "@/stores/router";

const TYPE_META: Record<string, { icon: LucideIcon; circle: string; label: string }> = {
  ORDER: { icon: Package, circle: "bg-primary/10 text-primary", label: "Orders" },
  RETURN: { icon: RotateCcw, circle: "bg-slate-500/10 text-slate-600 dark:text-slate-400", label: "Returns" },
  STOCK: { icon: BellRing, circle: "bg-amber-500/10 text-amber-600 dark:text-amber-400", label: "Stock" },
  SYSTEM: { icon: Megaphone, circle: "bg-muted text-muted-foreground", label: "System" },
};

const FILTERS = ["all", "ORDER", "RETURN", "STOCK", "SYSTEM"] as const;
type Filter = (typeof FILTERS)[number];

export function NotificationsView() {
  const navigate = useRouterStore((s) => s.navigate);
  const user = useAuthStore((s) => s.user);
  const openAuth = useUiStore((s) => s.openAuth);
  const items = useNotificationsStore((s) => s.items);
  const unread = useNotificationsStore((s) => s.unread);
  const loaded = useNotificationsStore((s) => s.loaded);
  const refresh = useNotificationsStore((s) => s.refresh);
  const markRead = useNotificationsStore((s) => s.markRead);
  const markAllRead = useNotificationsStore((s) => s.markAllRead);
  const [filter, setFilter] = useState<Filter>("all");

  // Auto-refresh on mount (page could be opened directly via #/notifications)
  useEffect(() => {
    void refresh();
  }, [refresh]);

  function openItem(n: Notification) {
    if (!n.read) void markRead(n.id);
    if (n.link) navigate(n.link);
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <EmptyState
          icon={Bell}
          title="Sign in to view your notifications"
          description="Order updates, return status, stock alerts and announcements."
          actionLabel="Sign in"
          onAction={() => openAuth("login")}
        />
      </div>
    );
  }

  const visible = filter === "all" ? items : items.filter((n) => n.type === filter);
  const countFor = (key: Filter) => (key === "all" ? items.length : items.filter((n) => n.type === key).length);

  return (
    <div className="mx-auto max-w-3xl px-3 py-5 sm:px-6 sm:py-8">
      {/* Page header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Order updates, return status, stock alerts and announcements.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={unread === 0}
          onClick={() => void markAllRead()}
        >
          <CheckCheck className="h-4 w-4" /> Mark all read
        </Button>
      </div>

      {/* Filter chips */}
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter notifications">
        {FILTERS.map((key) => {
          const active = filter === key;
          const label = key === "all" ? "All" : TYPE_META[key].label;
          return (
            <button
              key={key}
              onClick={() => setFilter(key)}
              aria-pressed={active}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {label}
              <span className={`ml-1.5 ${active ? "text-primary-foreground/80" : "text-muted-foreground/70"}`}>
                {countFor(key)}
              </span>
            </button>
          );
        })}
      </div>

      {/* List */}
      <div className="mt-4">
        {!loaded ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
          </div>
        ) : visible.length === 0 ? (
          items.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="You're all caught up"
              description="Order updates, return status and stock alerts will show up here."
              actionLabel="Continue shopping"
              onAction={() => navigate("/shop")}
            />
          ) : (
            <EmptyState
              icon={Bell}
              title={`No ${filter === "all" ? "" : TYPE_META[filter].label.toLowerCase()} notifications`}
              description="Try a different filter to see your other updates."
              actionLabel="View all"
              onAction={() => setFilter("all")}
            />
          )
        ) : (
          <div className="max-h-[70vh] space-y-2.5 overflow-y-auto pr-1 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border">
            {visible.map((n) => {
              const meta = TYPE_META[n.type] ?? TYPE_META.SYSTEM;
              return (
                <button
                  key={n.id}
                  onClick={() => openItem(n)}
                  className="flex w-full items-start gap-3.5 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40"
                >
                  <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.circle}`}>
                    <meta.icon className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className={`text-sm ${n.read ? "font-medium" : "font-semibold"}`}>{n.title}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</span>
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">{n.body}</span>
                    {n.link && (
                      <span className="mt-1.5 inline-block text-xs font-semibold text-primary">View details</span>
                    )}
                  </span>
                  {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
