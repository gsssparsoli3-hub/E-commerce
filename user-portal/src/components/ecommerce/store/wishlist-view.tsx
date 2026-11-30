"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Heart, Loader2, Package, ShoppingCart, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Price } from "../shared/price";
import { StarRating } from "../shared/star-rating";
import { QuickViewModal } from "../shared/quick-view-modal";
import { EmptyState } from "../shared/empty-state";
import { api } from "@/lib/client-api";
import { useAuthStore } from "@/stores/auth";
import { useUiStore } from "@/stores/ui";
import { useCartStore } from "@/stores/cart";
import { useWishlistStore } from "@/stores/wishlist";
import { useRouterStore } from "@/stores/router";
import type { Product } from "@/types";

export function WishlistView() {
  const navigate = useRouterStore((s) => s.navigate);
  const user = useAuthStore((s) => s.user);
  const openAuth = useUiStore((s) => s.openAuth);
  const products = useWishlistStore((s) => s.products);

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <EmptyState
          icon={Heart}
          title="Sign in to see your wishlist"
          description="Save products you love and find them anytime."
          actionLabel="Sign in"
          onAction={() => openAuth("login")}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-8">
      <h1 className="mb-6 text-2xl font-extrabold tracking-tight">
        My Wishlist <span className="text-base font-medium text-muted-foreground">({products.length} items)</span>
      </h1>
      {products.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Your wishlist is empty"
          description="Tap the heart on any product to save it here."
          actionLabel="Discover products"
          onAction={() => navigate("/shop")}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {products.map((p) => <WishlistItemRow key={p.id} product={p} />)}
        </div>
      )}
    </div>
  );
}

function WishlistItemRow({ product }: { product: Product }) {
  const addToCart = useCartStore((s) => s.add);
  const toggleWishlist = useWishlistStore((s) => s.toggle);
  const removeFromWishlist = useWishlistStore((s) => s.remove);

  const [detail, setDetail] = useState<Product | null>(null);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const [moving, setMoving] = useState(false);

  // Lazy per-item detail fetch — list payloads carry neither variants nor
  // per-variant stock. Small and cancellable on unmount.
  useEffect(() => {
    let cancelled = false;
    api<{ product: Product }>(`/products/${product.slug}`)
      .then((res) => { if (!cancelled) setDetail(res.product); })
      .catch(() => null);
    return () => { cancelled = true; };
  }, [product.slug]);

  const variants = detail?.variants ?? [];
  const hasVariants = variants.length > 0;
  // Variant-aware stock: sum of active variant stock, else the aggregate.
  const stock = hasVariants ? variants.reduce((s, v) => s + v.stock, 0) : (detail ?? product).stock;

  async function moveToCart() {
    if (stock === 0 || moving) return;
    // Need the detail to know whether options must be picked first.
    let d = detail;
    if (!d) {
      setMoving(true);
      try {
        d = (await api<{ product: Product }>(`/products/${product.slug}`)).product;
        setDetail(d);
      } catch {
        toast.error("Could not load product details");
        setMoving(false);
        return;
      }
      setMoving(false);
    }
    // Variant products go through the quick view so the option is picked there.
    if ((d.variants ?? []).length > 0) {
      setQuickViewOpen(true);
      return;
    }
    setMoving(true);
    const ok = await addToCart(product.id, 1);
    if (ok) {
      await removeFromWishlist(product.id);
      toast.success("Moved to cart", { description: product.name });
    }
    setMoving(false);
  }

  return (
    <Card className="p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <Link
          href={`#/product/${product.slug}`}
          className="relative mx-auto block h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-muted"
          aria-label={`View ${product.name}`}
        >
          <Image
            src={product.images[0] ?? "/brand/logo.png"}
            alt={product.name}
            fill
            sizes="96px"
            className="object-cover"
          />
        </Link>

        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {product.category.name}
          </p>
          <Link href={`#/product/${product.slug}`} className="block">
            <h3 className="line-clamp-2 text-sm font-semibold leading-5 hover:text-primary">
              {product.name}
            </h3>
          </Link>
          <StarRating rating={product.rating} count={product.reviewCount} size={12} />
          <Price price={product.price} mrp={product.mrp} size="sm" />
          <div className="pt-0.5">
            {stock === 0 ? (
              <Badge variant="secondary" className="gap-1 bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">
                <Package className="h-3 w-3" /> Out of stock
              </Badge>
            ) : stock <= 5 ? (
              <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                <TriangleAlert className="h-3 w-3" /> Only {stock} left
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <Package className="h-3 w-3" /> In stock
              </Badge>
            )}
          </div>
        </div>

        {/* Actions — stack full-width on mobile, right-aligned row on desktop */}
        <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row sm:items-center">
          <Button
            className="w-full rounded-full sm:w-auto"
            onClick={moveToCart}
            disabled={stock === 0 || moving}
            aria-label={`Move ${product.name} to cart`}
          >
            {moving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
            Move to cart
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-11 w-11 shrink-0 rounded-full"
            onClick={() => toggleWishlist(product.id)}
            aria-label={`Remove ${product.name} from wishlist`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Variant products: the quick view picks the option and removes the item on add */}
      <QuickViewModal
        product={product}
        open={quickViewOpen}
        onOpenChange={setQuickViewOpen}
        detail={detail}
        wishlisted
      />
    </Card>
  );
}
