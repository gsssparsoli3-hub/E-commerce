"use client";

import { create } from "zustand";
import { api } from "@/lib/client-api";
import { useAuthStore } from "@/stores/auth";

export type Notification = {
  id: string;
  type: string; // ORDER | RETURN | STOCK | SYSTEM
  title: string;
  body: string;
  link: string | null; // in-app hash route, e.g. "/orders"
  read: boolean;
  createdAt: string;
};

type NotificationsState = {
  items: Notification[];
  unread: number;
  loaded: boolean;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
};

/** Guard so overlapping refreshes (focus + interval) never double-fire. */
let refreshing = false;

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: [],
  unread: 0,
  loaded: false,

  // Silently no-ops when logged out or when the request fails (offline, expired session).
  refresh: async () => {
    if (typeof window === "undefined" || refreshing) return;
    if (!useAuthStore.getState().user) return;
    refreshing = true;
    try {
      const res = await api<{ notifications: Notification[]; unread: number }>("/notifications?take=50");
      set({ items: res.notifications, unread: res.unread, loaded: true });
    } catch {
      // keep the last known state — the next poll/focus will retry
    } finally {
      refreshing = false;
    }
  },

  markRead: async (id) => {
    const target = get().items.find((n) => n.id === id);
    if (!target || target.read) return;
    // optimistic
    set({
      items: get().items.map((n) => (n.id === id ? { ...n, read: true } : n)),
      unread: Math.max(0, get().unread - 1),
    });
    try {
      const res = await api<{ ok: boolean; unread: number }>("/notifications", {
        method: "PATCH",
        body: JSON.stringify({ id }),
      });
      set({ unread: res.unread });
    } catch {
      await get().refresh(); // restore server truth
    }
  },

  markAllRead: async () => {
    if (get().unread === 0) return;
    // optimistic
    set({ items: get().items.map((n) => ({ ...n, read: true })), unread: 0 });
    try {
      const res = await api<{ ok: boolean; unread: number }>("/notifications", {
        method: "PATCH",
        body: JSON.stringify({ all: true }),
      });
      set({ unread: res.unread });
    } catch {
      await get().refresh(); // restore server truth
    }
  },
}));

if (typeof window !== "undefined") {
  // Refresh as soon as the session resolves (fetchMe / login) and clear on logout
  useAuthStore.subscribe((state, prev) => {
    if (state.user && !prev.user) void useNotificationsStore.getState().refresh();
    if (!state.user && prev.user) {
      useNotificationsStore.setState({ items: [], unread: 0, loaded: false });
    }
  });

  // Initial refresh (no-ops while logged out; the subscription catches the login)
  void useNotificationsStore.getState().refresh();

  // Keep the bell fresh while the tab is open
  window.setInterval(() => void useNotificationsStore.getState().refresh(), 45_000);
  window.addEventListener("focus", () => void useNotificationsStore.getState().refresh());
}

/** Compact relative time, e.g. "2h ago" (falls back to a short date past a week). */
export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((Date.now() - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(iso));
}
