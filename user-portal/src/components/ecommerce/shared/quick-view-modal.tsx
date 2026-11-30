"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowRight, Loader2, Package, ShoppingCart, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Price } from "./price";
import { StarRating } from "./star-rating";
import { QuantityStepper } from "./quantity-stepper";
import { VariantSelector } from "./variant-selector";
import { api } from "@/lib/client-api";
import { useCartStore } from "@/stores/cart";
import { useWishlistStore } from "@/stores/wishlist";
import { useRouterStore } from "@/stores/router";
import type { Product } from "@/types";

// Product API responses carry lowStockThreshold; it is not on the shared Product type yet.
type ProductWithStockMeta = Product & { lowStockThreshold?: number };

/** First ~120 characters, cut at a word boundary. */
function shortDescription(text: string, max = 120): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trimEnd()}…`;
}

/**
 * Quick-view dialog for product cards (home grid, shop grid) and the wishlist.
 * List payloads don't carry variants, so the full product detail is fetched
 * when the dialog opens (unless the caller already has it — `detail`).
 *
 * `wishlisted` marks a wishlist context: once the add-to-cart succeeds the
 * item is removed from the wishlist and the toast reads "Moved to cart".
 */
export function QuickViewModal({
  product,
  open,
  onOpenChange,
  detail,
  wishlisted = false,
}: {
  /** Card/list payload — rendered immediately while the detail loads. */
  product: Product;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Full detail (with `variants`) when the caller already fetched it — skips the fetch. */
  detail?: Product | null;
  /** Wishlist context — remove the item after a successful add-to-cart. */
  wishlisted?: boolean;
}) {
  const navigate = useRouterStore((s) => s.navigate);
  const addToCart = useCartStore((s) => s.add);
  const removeFromWishlist = useWishlistStore((s) => s.remove);

  const [full, setFull] = useState<Product | null>(detail ?? null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [adding, setAdding] = useState(false);
  // The dialog is opened from an external button (not a DialogTrigger), so
  // focus return to that trigger is handled manually on close.
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) triggerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);

  // Reset interaction state + cached detail whenever the dialog (re)opens for a product.
  useEffect(() => {
    setQuantity(1);
    setSelectedVariantId("");
    setFull(detail ?? null);
    setFailed(false);
  }, [open, product.id]);

  // Fetch the full product when the dialog opens without a supplied detail.
  useEffect(() => {
    if (!open || detail) return;
    let cancelled = false;
    setLoading(true);
    api<{ product: Product }>(`/products/${product.slug}`)
      .then((res) => { if (!cancelled) setFull(res.product); })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, product.slug, detail]);

  const base = full ?? product;
  const variants = full?.variants ?? [];
  const hasVariants = variants.length > 0;
  const selectedVariant = hasVariants ? variants.find((v) => v.id === selectedVariantId) ?? null : null;
  const displayPrice = selectedVariant ? base.price + selectedVariant.priceDelta : base.price;
  const displayStock = selectedVariant ? selectedVariant.stock : base.stock;
  const outOfStock = hasVariants ? variants.every((v) => v.stock === 0) : base.stock === 0;
  const lowStockThreshold = (base as ProductWithStockMeta).lowStockThreshold ?? 5;
  const lowStock = !outOfStock && displayStock > 0 && displayStock <= lowStockThreshold;
  const needsVariant = hasVariants && !selectedVariant;
  const showSkeleton = loading && !full;

  async function handleAddToCart() {
    if (needsVariant || outOfStock || adding) return;
    setAdding(true);
    const ok = await addToCart(base.id, quantity, selectedVariant?.id);
    setAdding(false);
    if (!ok) return;
    const label = `${base.name}${selectedVariant ? ` · ${selectedVariant.label}` : ""}`;
    if (wishlisted) {
      onOpenChange(false);
      await removeFromWishlist(base.id);
      toast.success("Moved to cart", { description: label });
    } else {
      toast.success("Added to cart", { description: label });
      onOpenChange(false);
    }
  }

  function viewFullDetails() {
    onOpenChange(false);
    navigate(`/product/${product.slug}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          const trigger = triggerRef.current;
          triggerRef.current = null;
          // Return focus to the button that opened the dialog (e.g. the card's
          // quick-view button). Fall back to Radix's default when it's gone.
          if (trigger && trigger.isConnected) {
            event.preventDefault();
            trigger.focus();
          }
        }}
      >
        {showSkeleton ? (
          <div className="p-4 pt-5 sm:p-6">
            <DialogTitle className="sr-only">{product.name}</DialogTitle>
            <DialogDescription className="sr-only">Loading product details</DialogDescription>
            <div className="grid gap-4 sm:grid-cols-[10.5rem_1fr] sm:gap-5">
              <Skeleton className="mx-auto aspect-square w-full max-w-[10.5rem] rounded-xl sm:mx-0" />
              <div className="space-y-3">
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-7 w-1/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-9 w-2/3" />
                <Skeleton className="h-12 w-full rounded-full" />
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 pt-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-[10.5rem_1fr] sm:gap-5">
              <div className="relative mx-auto aspect-square w-full max-w-[10.5rem] overflow-hidden rounded-xl bg-muted sm:mx-0">
                <Image
                  src={base.images[0] ?? "/brand/logo.png"}
                  alt={base.name}
                  fill
                  sizes="(max-width: 640px) 264px, 168px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0 space-y-2">
                {base.brand && (
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">{base.brand}</p>
                )}
                <DialogTitle className="text-lg font-extrabold leading-tight tracking-tight">
                  {base.name}
                </DialogTitle>
                <StarRating rating={base.rating} count={base.reviewCount} size={13} />
                <Price price={displayPrice} mrp={base.mrp} size="md" />
                <DialogDescription className="line-clamp-3">
                  {shortDescription(base.description)}
                </DialogDescription>
              </div>
            </div>

            {hasVariants && (
              <div className="mt-4">
                <VariantSelector
                  variants={variants}
                  selectedVariantId={selectedVariantId}
                  onSelect={(id) => { setSelectedVariantId(id); setQuantity(1); }}
                  hint={needsVariant}
                />
              </div>
            )}

            {failed && (
              <p className="mt-3 text-xs font-medium text-muted-foreground">
                Options are temporarily unavailable — open the full page to pick one.
              </p>
            )}

            {/* Stock note + quantity */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {outOfStock ? (
                <Badge variant="secondary" className="gap-1 bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">
                  <Package className="h-3 w-3" /> Out of stock
                </Badge>
              ) : lowStock ? (
                <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  <TriangleAlert className="h-3 w-3" /> Only {displayStock} left
                </Badge>
              ) : (
                <Badge variant="secondary" className="gap-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <Package className="h-3 w-3" /> In stock
                </Badge>
              )}
              {!outOfStock && (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">Qty:</span>
                  <QuantityStepper
                    value={quantity}
                    onChange={setQuantity}
                    max={Math.max(1, Math.min(10, displayStock))}
                  />
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-4 space-y-2.5">
              <Button
                size="lg"
                className="w-full rounded-full text-base"
                onClick={handleAddToCart}
                disabled={outOfStock || needsVariant || adding}
              >
                {adding ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShoppingCart className="h-5 w-5" />}
                {wishlisted ? "Move to Cart" : "Add to Cart"}
              </Button>
              <button
                type="button"
                onClick={viewFullDetails}
                className="flex w-full items-center justify-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                View full details <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
