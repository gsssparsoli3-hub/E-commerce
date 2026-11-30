import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, serverError, unauthorized, isValidId, tooManyRequests } from "@/lib/api-helpers";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";
import { serializeProduct, productInclude } from "@/lib/serializers";

const activeVariantInclude = {
  variants: { where: { active: true }, select: { id: true, label: true, priceDelta: true, stock: true } },
} as const;

async function getCart(userId: string) {
  const items = await db.cartItem.findMany({
    where: { userId, product: { status: "ACTIVE" } }, // filter in DB, not JS
    orderBy: { createdAt: "desc" },
    include: { product: { include: productInclude } },
  });
  // Resolve variants for the lines that carry one (CartItem.variantId is a plain
  // string, not a relation) — one extra query, then join in memory.
  const variantIds = [...new Set(items.map((i) => i.variantId).filter((v) => v !== ""))];
  const variants = variantIds.length > 0
    ? await db.productVariant.findMany({ where: { id: { in: variantIds } } })
    : [];
  const variantMap = new Map(variants.map((v) => [v.id, v]));
  return items.map((i) => {
    const variant = i.variantId ? variantMap.get(i.variantId) : undefined;
    return {
      id: i.id,
      quantity: i.quantity,
      variantId: i.variantId,
      variantLabel: variant?.label ?? null,
      unitPrice: i.product.price + (variant?.priceDelta ?? 0),
      product: serializeProduct(i.product),
    };
  });
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) return json({ items: [] });
    return json({ items: await getCart(user.id) });
  } catch (error) {
    return serverError(error);
  }
}

// POST /api/cart — add to cart (or increment quantity)
// Body: { productId, quantity, variantId? } — variantId is required when the
// product has active variants ("Please select an option" otherwise).
export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(clientKey(req, "cart"), 60, 60_000);
    if (!rl.ok) {
      return tooManyRequests("Too many requests. Please slow down and try again shortly.", rl.retryAfterSec);
    }

    const user = await getSessionUser(req);
    if (!user) return unauthorized("Sign in to add items to your cart");

    const body = await req.json();
    const productId = String(body.productId ?? "");
    const variantId = String(body.variantId ?? "");
    const quantity = Math.max(1, Math.min(10, Number(body.quantity) || 1));

    const product = await db.product.findUnique({
      where: { id: productId },
      include: activeVariantInclude,
    });
    if (!product || product.status !== "ACTIVE") return notFound("Product not found");

    if (product.variants.length > 0 && !variantId) {
      return badRequest("Please select an option");
    }
    const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
    if (variantId && !variant) {
      return badRequest("This option is not available for this product");
    }

    // Stock check: variant stock when a variant is involved, product stock otherwise
    const stock = variant ? variant.stock : product.stock;
    if (stock < 1) return badRequest("This product is out of stock");

    const existing = await db.cartItem.findUnique({
      where: { userId_productId_variantId: { userId: user.id, productId, variantId } },
    });
    const newQty = Math.min(stock, (existing?.quantity ?? 0) + quantity);

    await db.cartItem.upsert({
      where: { userId_productId_variantId: { userId: user.id, productId, variantId } },
      update: { quantity: newQty },
      create: { userId: user.id, productId, variantId, quantity: newQty },
    });

    return json({ items: await getCart(user.id) });
  } catch (error) {
    return serverError(error);
  }
}

// PUT /api/cart — set quantity (0 or negative removes the line; integer only)
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) return unauthorized();

    const body = await req.json().catch(() => ({}));
    const itemId = String(body.itemId ?? "");
    const quantity = Number(body.quantity);

    if (!itemId || !isValidId(itemId)) return badRequest("itemId is required");
    if (!Number.isInteger(quantity)) return badRequest("Quantity must be a whole number");

    const item = await db.cartItem.findUnique({
      where: { id: itemId },
      include: { product: { include: activeVariantInclude } },
    });
    if (!item || item.userId !== user.id) return notFound("Cart item not found");
    const variant = item.variantId ? item.product.variants.find((v) => v.id === item.variantId) : undefined;
    const stock = variant ? variant.stock : item.product.stock;

    if (quantity <= 0) {
      await db.cartItem.delete({ where: { id: itemId } });
    } else {
      // Quantity is clamped to 1..10 and to available stock
      await db.cartItem.update({
        where: { id: itemId },
        data: { quantity: Math.min(stock, Math.min(10, quantity)) },
      });
    }
    return json({ items: await getCart(user.id) });
  } catch (error) {
    return serverError(error);
  }
}

// DELETE /api/cart?itemId= (single) or ?all=1 (clear)
export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) return unauthorized();

    const sp = req.nextUrl.searchParams;
    if (sp.get("all") === "1") {
      await db.cartItem.deleteMany({ where: { userId: user.id } });
    } else {
      const itemId = sp.get("itemId");
      if (!itemId || !isValidId(itemId)) return badRequest("itemId is required");
      const item = await db.cartItem.findUnique({ where: { id: itemId } });
      if (!item || item.userId !== user.id) return notFound("Cart item not found");
      await db.cartItem.delete({ where: { id: itemId } });
    }
    return json({ items: await getCart(user.id) });
  } catch (error) {
    return serverError(error);
  }
}
