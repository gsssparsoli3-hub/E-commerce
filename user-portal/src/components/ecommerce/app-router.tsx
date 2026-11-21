"use client";

import { HomeView } from "./store/home-view";
import { ShopView } from "./store/shop-view";
import { ProductView } from "./store/product-view";
import { CartView } from "./store/cart-view";
import { CheckoutView } from "./store/checkout-view";
import { OrdersView } from "./store/orders-view";
import { NotificationsView } from "./store/notifications-view";
import { WishlistView } from "./store/wishlist-view";
import { ProfileView } from "./store/profile-view";
import { TrackView } from "./store/track-view";
import { ResetPasswordView } from "./store/reset-password-view";
import { EmptyState } from "./shared/empty-state";
import { Compass } from "lucide-react";
import { useRoute, useRouterStore } from "@/stores/router";
import { useDocumentTitle } from "@/hooks/use-document-title";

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
