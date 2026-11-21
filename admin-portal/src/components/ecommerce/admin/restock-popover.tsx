"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/client-api";
import type { ProductVariant } from "@/types";

/**
 * Inline restock control shared by the dashboard low-stock panel and the
 * products table stock badges.
 *
 * - Products WITHOUT active variants: a single "new stock quantity" input
 *   (absolute) saved via PATCH /api/admin/products/<id>.
 * - Products WITH active variants: one delta input per variant (label +
 *   current stock). Saves per-variant absolute stocks via the same PATCH
 *   (`variantStock`), after which the server recomputes the aggregate.
 */
export function RestockPopover({
  product,
  onDone,
  children,
}: {
  product: { id: string; name: string; stock: number };
  onDone: () => void;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const [variants, setVariants] = useState<ProductVariant[] | null>(null);
  const [deltas, setDeltas] = useState<Record<string, string>>({});

  function close() {
    setOpen(false);
    setQty("");
    setVariants(null);
    setDeltas({});
    setBusy(false);
  }

  // When the popover opens, load the product's variants (needs the admin
  // product detail — the low-stock panel payload doesn't carry them).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api<{ product: { variants?: ProductVariant[] } }>(`/admin/products/${product.id}`)
      .then((res) => {
        if (cancelled) return;
        setVariants((res.product.variants ?? []).filter((v) => v.active));
      })
      .catch(() => {
        if (!cancelled) setVariants([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, product.id]);

  async function save() {
    if (variants && variants.length > 0) {
      const entries = variants
        .map((v) => ({ variant: v, delta: deltas[v.id]?.trim() }))
        .filter((e): e is { variant: ProductVariant; delta: string } => e.delta !== undefined && e.delta !== "");
      if (entries.length === 0) {
        toast.error("Enter a quantity for at least one variant");
        return;
      }
      const payload = entries.map(({ variant, delta }) => ({
        id: variant.id,
        stock: Math.max(0, variant.stock + Math.round(Number(delta) || 0)),
      }));
      if (payload.some((p) => !Number.isFinite(p.stock))) {
        toast.error("Enter valid quantities");
        return;
      }
      setBusy(true);
      try {
        await api(`/admin/products/${product.id}`, {
          method: "PATCH",
          body: JSON.stringify({ variantStock: payload }),
        });
        toast.success("Variant stock updated", { description: product.name });
        close();
        onDone();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not update stock");
        setBusy(false);
      }
      return;
    }

    const value = Math.round(Number(qty));
    if (qty.trim() === "" || !Number.isFinite(value) || value < 0) {
      toast.error("Enter a valid stock quantity");
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ stock: value }),
      });
      toast.success(`Stock set to ${value}`, { description: product.name });
      close();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update stock");
      setBusy(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        {children ? (
          <button type="button" className="inline-flex cursor-pointer" aria-label={`Restock ${product.name}`}>
            {children}
          </button>
        ) : (
          <Button variant="outline" size="sm">Restock</Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-72" align="end">
        <div className="space-y-3">
          <div className="space-y-0.5">
            <p className="line-clamp-1 text-sm font-semibold">{product.name}</p>
            <p className="text-xs text-muted-foreground">
              {variants === null
                ? "Loading variants…"
                : variants.length > 0
                  ? `${product.stock} in stock across ${variants.length} options.`
                  : `Currently ${product.stock} in stock.`}
            </p>
          </div>

          {variants === null ? (
            <div className="flex items-center justify-center py-2">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : variants.length > 0 ? (
            <div className="space-y-2">
              <Label className="text-xs">Add stock per option</Label>
              {variants.map((v) => (
                <div key={v.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs font-medium" title={v.label}>
                    {v.label}
                    <span className="ml-1 font-normal text-muted-foreground">({v.stock})</span>
                  </span>
                  <Input
                    type="number"
                    step={1}
                    inputMode="numeric"
                    className="h-8 w-20"
                    value={deltas[v.id] ?? ""}
                    onChange={(e) => setDeltas((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    placeholder="+0"
                    aria-label={`Restock delta for ${v.label}`}
                  />
                </div>
              ))}
              <p className="text-[11px] text-muted-foreground">Deltas are added to each option&apos;s current stock.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor={`restock-${product.id}`} className="text-xs">New stock quantity</Label>
              <Input
                id={`restock-${product.id}`}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="e.g. 25"
              />
              <p className="text-[11px] text-muted-foreground">Sets stock to this exact amount, not a delta.</p>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={close} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={busy || variants === null}>
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Update stock
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
