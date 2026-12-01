"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Bell, BellRing, ChevronDown, Heart, LayoutDashboard, LogOut, MapPin, Megaphone, Menu,
  Package, RotateCcw, Search, ShoppingCart, User, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ThemeToggle } from "../shared/theme-toggle";
import { SearchBar } from "../shared/search-bar";
import { useAuthStore } from "@/stores/auth";
import { useCartStore } from "@/stores/cart";
import { useSettingsStore } from "@/stores/settings";
import { useWishlistStore } from "@/stores/wishlist";
import { useUiStore } from "@/stores/ui";
import { useRoute, useRouterStore } from "@/stores/router";
import { timeAgo, useNotificationsStore, type Notification } from "@/stores/notifications";
import type { Category } from "@/types";
import { api } from "@/lib/client-api";

export function Header() {
  const settings = useSettingsStore((s) => s.settings);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const cartCount = useCartStore((s) => s.count());
  const wishlistCount = useWishlistStore((s) => s.ids.length);
  const openAuth = useUiStore((s) => s.openAuth);
  const navigate = useRouterStore((s) => s.navigate);
  const { query } = useRoute();
  const [announcementOpen, setAnnouncementOpen] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    api<{ categories: Category[] }>("/categories").then((r) => setCategories(r.categories)).catch(() => null);
  }, []);

  const wishlistEnabled = settings?.wishlistEnabled ?? true;

  return (
    <header className="sticky top-0 z-50 w-full">
      {/* Announcement bar */}
      {settings?.announcement && announcementOpen && (
        <div className="flex items-center justify-center gap-3 bg-primary px-10 py-1.5 text-center text-[13px] font-medium text-primary-foreground">
          <p>{settings.announcement}</p>
          <button
            onClick={() => setAnnouncementOpen(false)}
            className="absolute right-3 rounded-full p-0.5 hover:bg-primary-foreground/20"
            aria-label="Dismiss announcement"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        {/* Main bar */}
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:gap-4 sm:px-6">
          {/* Mobile menu */}
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9 lg:hidden" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetTitle className="sr-only">Navigation menu</SheetTitle>
              <MobileMenu categories={categories} onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>

          {/* Logo */}
          <Link href="#/" className="flex items-center gap-2" aria-label={`${settings?.siteName ?? "Store"} home`}>
            {settings?.logoUrl ? (
              <Image src={settings.logoUrl} alt="" width={32} height={32} className="h-8 w-8 rounded-lg object-contain" />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-black text-primary-foreground">
                {(settings?.siteName ?? "S").charAt(0)}
              </span>
            )}
            <span className="hidden text-lg font-extrabold tracking-tight sm:block">
              {settings?.siteName ?? "Store"}
            </span>
          </Link>

          {/* Search (desktop) */}
          <div className="mx-auto hidden w-full max-w-xl lg:block">
            <SearchBar initialQuery={query.get("search") ?? ""} />
          </div>

          <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
            <ThemeToggle />

            {wishlistEnabled && (
              <Button
                variant="ghost"
                size="icon"
                className="relative h-9 w-9"
                onClick={() => (user ? navigate("/wishlist") : openAuth("login"))}
                aria-label={`Wishlist (${wishlistCount} items)`}
              >
                <Heart className="h-4.5 w-4.5" />
                {user && wishlistCount > 0 && (
                  <Badge className="absolute -right-0.5 -top-0.5 h-4 min-w-4 rounded-full px-1 text-[9px]">
                    {wishlistCount}
                  </Badge>
                )}
              </Button>
            )}

            {/* Notifications (signed in only) */}
            {user && <NotificationsMenu />}

            {/* Account */}
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label="Account menu">
                    <User className="h-4.5 w-4.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <p className="truncate text-sm font-semibold">{user.name}</p>
                    <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate("/orders")}>
                    <Package className="h-4 w-4" /> My Orders
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate("/wishlist")}>
                    <Heart className="h-4 w-4" /> Wishlist
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate("/profile")}>
                    <MapPin className="h-4 w-4" /> Profile & Addresses
                  </DropdownMenuItem>
                  {user.role === "ADMIN" && settings?.adminUrl && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => {
                          // Scheme gate: the URL comes from admin settings — never
                          // honor javascript: / data: style injections.
                          const url = String(settings.adminUrl);
                          if (/^https?:\/\//i.test(url)) window.location.href = url;
                        }}
                        className="font-semibold text-primary"
                      >
                        <LayoutDashboard className="h-4 w-4" /> Admin Panel
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={async () => {
                      await logout();
                      navigate("/");
                    }}
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button size="sm" className="h-9 rounded-full px-4" onClick={() => openAuth("login")}>
                Sign in
              </Button>
            )}

            {/* Cart */}
            <Button
              variant="ghost"
              size="icon"
              className="relative h-9 w-9"
              onClick={() => navigate("/cart")}
              aria-label={`Cart (${cartCount} items)`}
            >
              <ShoppingCart className="h-4.5 w-4.5" />
              {cartCount > 0 && (
                <Badge className="absolute -right-0.5 -top-0.5 h-4 min-w-4 rounded-full px-1 text-[9px]">
                  {cartCount}
                </Badge>
              )}
            </Button>
          </div>
        </div>

        {/* Search (mobile) */}
        <div className="border-t px-3 py-2 lg:hidden">
          <SearchBar initialQuery={query.get("search") ?? ""} />
        </div>

        {/* Category nav (desktop) */}
        <nav className="hidden border-t lg:block" aria-label="Categories">
          <div className="mx-auto flex max-w-7xl items-center gap-6 px-6">
            <button
              onClick={() => navigate("/shop")}
              className="flex items-center gap-1 py-2.5 text-sm font-semibold hover:text-primary"
            >
              All Products <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {categories.slice(0, 6).map((c) => (
              <button
                key={c.id}
                onClick={() => navigate(`/shop?category=${c.slug}`)}
                className="py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {c.name}
              </button>
            ))}
            <button
              onClick={() => navigate("/shop?sort=discount")}
              className="ml-auto flex items-center gap-1 py-2.5 text-sm font-semibold text-primary"
            >
              <Search className="h-3.5 w-3.5" /> Deals
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}

function MobileMenu({ categories, onNavigate }: { categories: Category[]; onNavigate: () => void }) {
  const navigate = useRouterStore((s) => s.navigate);

  const go = (to: string) => {
    navigate(to);
    onNavigate();
  };

  const links = [
    { label: "Home", to: "/" },
    { label: "Shop All", to: "/shop" },
    { label: "Track Order", to: "/track" },
    { label: "My Orders", to: "/orders" },
    { label: "Notifications", to: "/notifications" },
    { label: "Wishlist", to: "/wishlist" },
    { label: "Profile", to: "/profile" },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="border-b p-4">
        <p className="text-base font-extrabold">Menu</p>
      </div>
      <nav className="flex-1 overflow-y-auto p-2" aria-label="Mobile navigation">
        {links.map((l) => (
          <button
            key={l.to}
            onClick={() => go(l.to)}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-muted"
          >
            {l.label}
          </button>
        ))}
        <p className="mt-4 px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Categories
        </p>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => go(`/shop?category=${c.slug}`)}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {c.name}
          </button>
        ))}
      </nav>
    </div>
  );
}

const TYPE_META: Record<string, { icon: LucideIcon; circle: string }> = {
  ORDER: { icon: Package, circle: "bg-primary/10 text-primary" },
  RETURN: { icon: RotateCcw, circle: "bg-slate-500/10 text-slate-600 dark:text-slate-400" },
  STOCK: { icon: BellRing, circle: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  SYSTEM: { icon: Megaphone, circle: "bg-muted text-muted-foreground" },
};

/** Bell + unread badge + latest notifications dropdown (desktop and mobile header). */
function NotificationsMenu() {
  const navigate = useRouterStore((s) => s.navigate);
  const items = useNotificationsStore((s) => s.items);
  const unread = useNotificationsStore((s) => s.unread);
  const loaded = useNotificationsStore((s) => s.loaded);
  const refresh = useNotificationsStore((s) => s.refresh);
  const markRead = useNotificationsStore((s) => s.markRead);
  const markAllRead = useNotificationsStore((s) => s.markAllRead);
  const [open, setOpen] = useState(false);

  function openItem(n: Notification) {
    if (!n.read) void markRead(n.id);
    if (n.link) navigate(n.link);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void refresh(); // catch anything newer than the last poll
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label="Notifications">
          <Bell className="h-4.5 w-4.5" />
          {unread > 0 && (
            <Badge className="absolute -right-0.5 -top-0.5 h-4 min-w-4 rounded-full px-1 text-[9px]">
              {unread > 9 ? "9+" : unread}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 sm:w-96">
        {/* Header */}
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
              {unread} unread
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-7 px-2 text-xs"
            disabled={unread === 0}
            onClick={() => void markAllRead()}
          >
            Mark all read
          </Button>
        </div>

        {/* Latest items */}
        <ScrollArea className="max-h-80 [&>[data-slot=scroll-area-viewport]]:max-h-80">
          {!loaded ? (
            <div className="space-y-1 p-2">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
                <Bell className="h-5 w-5 text-muted-foreground" />
              </span>
              <p className="text-sm font-semibold">You're all caught up</p>
              <p className="text-xs text-muted-foreground">No new notifications right now.</p>
            </div>
          ) : (
            <div className="divide-y">
              {items.slice(0, 8).map((n) => {
                const meta = TYPE_META[n.type] ?? { icon: Bell, circle: "bg-muted text-muted-foreground" };
                return (
                  <button
                    key={n.id}
                    onClick={() => openItem(n)}
                    className={`flex w-full items-start gap-3 border-l-2 px-4 py-3 text-left transition-colors hover:bg-muted/50 ${
                      n.read ? "border-transparent" : "border-primary"
                    }`}
                  >
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${meta.circle}`}>
                      <meta.icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-sm ${n.read ? "font-medium" : "font-semibold"}`}>
                          {n.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollArea>

        {/* Footer */}
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => {
              setOpen(false);
              navigate("/notifications");
            }}
          >
            View all notifications
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
