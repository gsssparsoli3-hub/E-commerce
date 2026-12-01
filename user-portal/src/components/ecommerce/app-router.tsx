"use client";

import type React from "react";
import nextDynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { EmptyState } from "./shared/empty-state";
import { Compass } from "lucide-react";
import { useRoute, useRouterStore } from "@/stores/router";
import { useDocumentTitle } from "@/hooks/use-document-title";

/** Route-level code splitting: each view ships as its own lazy chunk so the
 *  first paint only downloads what the current route needs. */
const ViewSkeleton = () => (
  <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Loading">
    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
  </div>
);
const dynamicView = <T extends React.ComponentType<any>>(
  load: () => Promise<{ default?: T } | T & Record<string, unknown>>,
) => nextDynamic(load as never, { loading: ViewSkeleton });

const HomeView = dynamicView(() => import("./store/home-view").then((m) => ({ default: m.HomeView })));
const ShopView = dynamicView(() => import("./store/shop-view").then((m) => ({ default: m.ShopView })));
const ProductView = dynamicView(() => import("./store/product-view").then((m) => ({ default: m.ProductView })));
const CartView = dynamicView(() => import("./store/cart-view").then((m) => ({ default: m.CartView })));
const CheckoutView = dynamicView(() => import("./store/checkout-view").then((m) => ({ default: m.CheckoutView })));
const OrdersView = dynamicView(() => import("./store/orders-view").then((m) => ({ default: m.OrdersView })));
const NotificationsView = dynamicView(() => import("./store/notifications-view").then((m) => ({ default: m.NotificationsView })));
const WishlistView = dynamicView(() => import("./store/wishlist-view").then((m) => ({ default: m.WishlistView })));
const ProfileView = dynamicView(() => import("./store/profile-view").then((m) => ({ default: m.ProfileView })));
const TrackView = dynamicView(() => import("./store/track-view").then((m) => ({ default: m.TrackView })));
const ResetPasswordView = dynamicView(() => import("./store/reset-password-view").then((m) => ({ default: m.ResetPasswordView })));
const UpiPaymentView = dynamicView(() => import("./store/upi-payment-view").then((m) => ({ default: m.UpiPaymentView })));

/** Client-side view switch for the storefront (hash router). */
export function AppRouter() {
  const { segments } = useRoute();
  const navigate = useRouterStore((s) => s.navigate);

  const [root, param] = segments;

  const VIEW_TITLES: Record<string, string> = {
    shop: "Shop",
    cart: "Shopping Cart",
    checkout: "Checkout",
    orders: "My Orders",
    notifications: "Notifications",
    wishlist: "My Wishlist",
    profile: "My Account",
    track: "Track Order",
    "reset-password": "Reset Password",
    "upi-pay": "Complete UPI Payment",
  };
  // product titles are set by ProductView (needs the fetched product name)
  useDocumentTitle(root && root !== "product" ? VIEW_TITLES[root] : null);

  switch (root) {
    case undefined:
      return <HomeView />;
    case "shop":
      return <ShopView />;
    case "product":
      return param ? <ProductView slug={param} /> : <NotFound onHome={() => navigate("/")} />;
    case "cart":
      return <CartView />;
    case "checkout":
      return <CheckoutView />;
    case "orders":
      return <OrdersView />;
    case "notifications":
      return <NotificationsView />;
    case "wishlist":
      return <WishlistView />;
    case "profile":
      return <ProfileView />;
    case "track":
      return <TrackView />;
    case "reset-password":
      return <ResetPasswordView />;
    case "upi-pay":
      return param ? <UpiPaymentView orderId={param} /> : <NotFound onHome={() => navigate("/")} />;
    default:
      return <NotFound onHome={() => navigate("/")} />;
  }
}

function NotFound({ onHome }: { onHome: () => void }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="The page you're looking for doesn't exist or was moved."
        actionLabel="Go home"
        onAction={onHome}
      />
    </div>
  );
}
