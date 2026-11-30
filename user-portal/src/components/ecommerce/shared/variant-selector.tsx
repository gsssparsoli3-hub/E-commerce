"use client";

import { cn } from "@/lib/utils";
import type { ProductVariant } from "@/types";

/**
 * Variant chips grouped by groupName — extracted from the product detail page
 * so the PDP and the quick-view modal share one identical implementation
 * (selection state stays controlled by the parent).
 */
export function VariantSelector({
  variants,
  selectedVariantId,
  onSelect,
  hint = false,
  className,
}: {
  variants: ProductVariant[];
  selectedVariantId: string;
  onSelect: (variantId: string) => void;
  /** Show the "Please select an option" gate hint (matches the PDP wording). */
  hint?: boolean;
  className?: string;
}) {
  const selectedVariant = variants.find((v) => v.id === selectedVariantId) ?? null;
  const groupLabel = variants.find((v) => v.groupName)?.groupName ?? "Option";

  return (
    <div className={cn("space-y-2", className)}>
      <p className="text-sm font-bold">
        {groupLabel}:{" "}
        <span className={cn("font-semibold", selectedVariant ? "text-foreground" : "text-muted-foreground")}>
          {selectedVariant ? selectedVariant.label : "Select an option"}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {variants.map((v) => {
          const selected = v.id === selectedVariantId;
          return (
            <button
              key={v.id}
              type="button"
              disabled={v.stock === 0}
              onClick={() => onSelect(v.id)}
              aria-pressed={selected}
              aria-label={`${groupLabel} ${v.label}${v.stock === 0 ? " (out of stock)" : ""}`}
              className={cn(
                "min-w-11 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition",
                selected
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-input bg-background hover:border-primary/50 hover:text-foreground",
                v.stock === 0 && "cursor-not-allowed border-dashed text-muted-foreground line-through opacity-60 hover:border-input"
              )}
            >
              {v.label}
            </button>
          );
        })}
      </div>
      {hint && <p className="text-xs font-semibold text-destructive">Please select an option</p>}
    </div>
  );
}
