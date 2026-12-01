import { db } from "@/lib/db";

// Shared helpers for the abandoned-carts endpoints (GET list + POST reminder).
// A cart item is "stale" when its last activity (updatedAt) is older than
// STALE_DAYS. Carts are grouped per customer and sorted by cart value.

export const STALE_DAYS = 7; // cart untouched for this long = abandoned

function firstImage(imagesJson: string): string {
  try {
    const parsed = JSON.parse(imagesJson || "[]") as unknown;
    return Array.isArray(parsed) && typeof parsed[0] === "string" ? parsed[0] : "";
  } catch {
    return "";
  }
}

export type StaleItem = {
  id: string;
  productId: string;
  name: string;
  slug: string;
  image: string;
  variantLabel: string | null;
  quantity: number;
  unitPrice: number; // paise (product price + variant delta)
  lineTotal: number; // paise
  updatedAt: string;
};

export type StaleCart = {
  userId: string;
  name: string;
  email: string;
  itemCount: number; // sum of quantities
  totalValue: number; // paise
  lastActiveAt: string; // most recent stale activity
  daysStale: number;
  items: StaleItem[];
};

/** Load stale cart items (optionally scoped to one customer).
 *  `take` caps the scan — stale rows are never deleted so this table only
 *  grows; an unbounded findMany would slow every abandoned-carts view. */
export async function loadStaleCartItems(opts: { userId?: string; take?: number } = {}) {
  const cutoff = new Date(Date.now() - STALE_DAYS * 24 * 3600 * 1000);
  return db.cartItem.findMany({
    where: { updatedAt: { lt: cutoff }, ...(opts.userId ? { userId: opts.userId } : {}) },
    orderBy: { updatedAt: "desc" },
    take: opts.take ?? 2000,
    include: {
      user: { select: { id: true, name: true, email: true } },
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          images: true,
          variants: { select: { id: true, label: true, priceDelta: true }, where: { active: true } },
        },
      },
    },
  });
}

/** Group stale items per customer, sorted by cart value (desc). */
export function groupStaleCarts(items: Awaited<ReturnType<typeof loadStaleCartItems>>): StaleCart[] {
  const byUser = new Map<string, StaleCart>();
  for (const item of items) {
    const variant = item.variantId
      ? item.product.variants.find((v) => v.id === item.variantId) ?? null
      : null;
    const unitPrice = item.product.price + (variant?.priceDelta ?? 0);
    const stale: StaleItem = {
      id: item.id,
      productId: item.product.id,
      name: item.product.name,
      slug: item.product.slug,
      image: firstImage(item.product.images),
      variantLabel: variant?.label ?? null,
      quantity: item.quantity,
      unitPrice,
      lineTotal: unitPrice * item.quantity,
      updatedAt: item.updatedAt.toISOString(),
    };

    let cart = byUser.get(item.userId);
    if (!cart) {
      cart = {
        userId: item.userId,
        name: item.user.name,
        email: item.user.email,
        itemCount: 0,
        totalValue: 0,
        lastActiveAt: item.updatedAt.toISOString(),
        items: [],
      };
      byUser.set(item.userId, cart);
    }
    cart.items.push(stale);
    cart.itemCount += stale.quantity;
    cart.totalValue += stale.lineTotal;
    if (stale.updatedAt > cart.lastActiveAt) cart.lastActiveAt = stale.updatedAt;
  }

  return [...byUser.values()]
    .map((cart) => ({
      ...cart,
      daysStale: Math.floor((Date.now() - new Date(cart.lastActiveAt).getTime()) / (24 * 3600 * 1000)),
    }))
    .sort((a, b) => b.totalValue - a.totalValue);
}
