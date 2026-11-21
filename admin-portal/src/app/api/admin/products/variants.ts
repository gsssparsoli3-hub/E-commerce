import type { Prisma } from "@prisma/client";

// Shared helpers for the admin product variant endpoints (create + update).
// Invariant: when a product has ACTIVE variants, Product.stock == sum of those
// variants' stock (recomputed on every admin save that touches variants).

export type VariantInput = {
  id?: string;
  label: string;
  groupName: string | null;
  sku: string | null;
  priceDelta: number;
  stock: number;
  active: boolean;
  position: number;
};

/** Validate + normalize an incoming `variants` array; returns an error message on bad input. */
export function normalizeVariants(raw: unknown): { variants: VariantInput[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Variants must be an array" };
  const variants: VariantInput[] = [];
  const seenIds = new Set<string>();
  for (const entry of raw) {
    const v = (entry ?? {}) as Record<string, unknown>;
    const label = String(v.label ?? "").trim();
    if (!label) return { error: "Every variant needs a label" };
    const priceDelta = Math.round(Number(v.priceDelta) || 0);
    if (Math.abs(priceDelta) > 100_000_000) return { error: "Variant price delta is too large" };
    const stock = Math.max(0, Math.round(Number(v.stock) || 0));
    const id = typeof v.id === "string" && v.id ? v.id : undefined;
    if (id) {
      if (seenIds.has(id)) return { error: "Duplicate variant in the list" };
      seenIds.add(id);
    }
    variants.push({
      ...(id ? { id } : {}),
      label,
      groupName: v.groupName ? String(v.groupName).trim() : null,
      sku: v.sku ? String(v.sku).trim() : null,
      priceDelta,
      stock,
      active: v.active !== false,
      position: Math.round(Number(v.position) || 0),
    });
  }
  return { variants };
}

/** Sum of stock across ACTIVE variants — the product-level aggregate. */
export function activeVariantStock(variants: { active: boolean; stock: number }[]): number {
  return variants.filter((v) => v.active).reduce((s, v) => s + v.stock, 0);
}

/**
 * Replace a product's variant set with the payload (upsert by id, delete the
 * missing ones) and return the recomputed ACTIVE-variant stock aggregate.
 * Must run inside a transaction with the product update.
 */
export async function syncVariants(
  tx: Prisma.TransactionClient,
  productId: string,
  variants: VariantInput[]
): Promise<number> {
  const keepIds = variants.map((v) => v.id).filter((id): id is string => Boolean(id));
  await tx.productVariant.deleteMany({
    where: keepIds.length > 0 ? { productId, id: { notIn: keepIds } } : { productId },
  });
  for (const [index, v] of variants.entries()) {
    const data = {
      label: v.label,
      groupName: v.groupName,
      sku: v.sku,
      priceDelta: v.priceDelta,
      stock: v.stock,
      active: v.active,
      position: v.position || index,
    };
    if (v.id) {
      const updated = await tx.productVariant.updateMany({ where: { id: v.id, productId }, data });
      if (updated.count === 0) {
        // id from another product (or stale) — create instead of silently dropping
        await tx.productVariant.create({ data: { productId, ...data } });
      }
    } else {
      await tx.productVariant.create({ data: { productId, ...data } });
    }
  }
  return activeVariantStock(variants);
}
