import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, forbidden, serverError, slugify } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { notifyMany } from "@/lib/notifications";
import { logAdmin } from "@/lib/audit";
import { serializeProduct, productInclude } from "@/lib/serializers";
import { normalizeVariants, syncVariants, type VariantInput } from "../variants";

type Params = { params: Promise<{ id: string }> };

// GET /api/admin/products/[id] — single product incl. variants (admin detail)
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();
    const { id } = await params;
    const product = await db.product.findUnique({ where: { id }, include: productInclude });
    if (!product) return notFound("Product not found");
    return json({ product: serializeProduct(product) });
  } catch (error) {
    return serverError(error);
  }
}

/** Validated low-stock threshold (int, >= 0) or null when the field is absent. */
function parseLowStockThreshold(value: unknown): number | null | "invalid" {
  if (value === undefined) return null;
  const threshold = Math.round(Number(value));
  if (!Number.isFinite(threshold) || threshold < 0) return "invalid";
  return threshold;
}

/**
 * Back-in-stock fan-out: notify every customer holding a pending alert for
 * this product (notifiedAt = null) and mark those alerts as sent. Fire-and-
 * forget safe — a notification failure must never break the product update.
 */
async function notifyBackInStock(product: { id: string; name: string; slug: string }) {
  try {
    const alerts = await db.backInStockAlert.findMany({
      where: { productId: product.id, notifiedAt: null },
      select: { userId: true },
    });
    if (alerts.length === 0) return;
    await notifyMany(alerts.map((a) => a.userId), {
      type: "STOCK",
      title: `${product.name} is back in stock`,
      body: `Good news — ${product.name} is available again. Order now before it sells out.`,
      link: `/product/${product.slug}`,
    });
    await db.backInStockAlert.updateMany({
      where: { productId: product.id, notifiedAt: null },
      data: { notifiedAt: new Date() },
    });
  } catch (error) {
    console.error("[back-in-stock] fanout failed:", error);
  }
}

// PUT /api/admin/products/[id] — update product
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();
    const { id } = await params;

    const existing = await db.product.findUnique({ where: { id } });
    if (!existing) return notFound("Product not found");

    const body = await req.json();
    const data: Record<string, unknown> = {};

    // Variants payload — when present it REPLACES the full variant set and the
    // product stock is recomputed as the sum of ACTIVE variant stocks.
    let variants: VariantInput[] | null = null;
    if (body.variants !== undefined) {
      const normalized = normalizeVariants(body.variants);
      if ("error" in normalized) return badRequest(normalized.error);
      variants = normalized.variants;
    }

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 3) return badRequest("Product name is required");
      data.name = name;
      if (slugify(name) !== existing.slug) data.slug = `${slugify(name)}-${Date.now().toString(36).slice(-4)}`;
    }
    if (body.description !== undefined) data.description = String(body.description).trim();
    if (body.price !== undefined) {
      const price = Math.round(Number(body.price));
      if (!price || price < 100) return badRequest("Enter a valid price");
      data.price = price;
    }
    if (body.mrp !== undefined) data.mrp = Math.round(Number(body.mrp) || Number(body.price));
    if (body.stock !== undefined) data.stock = Math.max(0, Number(body.stock) || 0);
    const lowStockThreshold = parseLowStockThreshold(body.lowStockThreshold);
    if (lowStockThreshold === "invalid") return badRequest("Low-stock threshold must be a whole number of 0 or more");
    if (lowStockThreshold !== null) data.lowStockThreshold = lowStockThreshold;
    if (body.categoryId !== undefined) data.categoryId = String(body.categoryId);
    if (body.images !== undefined) {
      const images = Array.isArray(body.images) ? body.images.filter((i: unknown) => typeof i === "string" && i) : [];
      if (images.length === 0) return badRequest("Add at least one product image");
      data.images = JSON.stringify(images);
    }
    if (body.tags !== undefined) data.tags = JSON.stringify(Array.isArray(body.tags) ? body.tags : []);
    if (body.brand !== undefined) data.brand = body.brand ? String(body.brand).trim() : null;
    if (body.warranty !== undefined) data.warranty = body.warranty ? String(body.warranty).trim() : null;
    if (body.highlights !== undefined) data.highlights = JSON.stringify(Array.isArray(body.highlights) ? body.highlights.filter((h: unknown) => typeof h === "string" && String(h).trim()) : []);
    if (body.specifications !== undefined) data.specifications = JSON.stringify(body.specifications && typeof body.specifications === "object" ? body.specifications : {});
    if (body.featured !== undefined) data.featured = body.featured === true;
    if (body.status !== undefined && ["ACTIVE", "DRAFT", "ARCHIVED"].includes(body.status)) data.status = body.status;

    const wasOutOfStock = existing.stock <= 0;
    const product = await db.$transaction(async (tx) => {
      // Invariant guard: products with ACTIVE variants derive stock from the
      // variants — a direct stock value is replaced by the aggregate.
      if (variants === null && data.stock !== undefined) {
        const activeCount = await tx.productVariant.count({ where: { productId: id, active: true } });
        if (activeCount > 0) {
          const agg = await tx.productVariant.aggregate({
            where: { productId: id, active: true },
            _sum: { stock: true },
          });
          data.stock = agg._sum.stock ?? 0;
        }
      }
      let saved = await tx.product.update({ where: { id }, data, include: productInclude });
      if (variants !== null) {
        const aggregate = await syncVariants(tx, id, variants);
        const activeCount = variants.filter((v) => v.active).length;
        if (activeCount > 0) {
          saved = await tx.product.update({ where: { id }, data: { stock: aggregate }, include: productInclude });
        }
      }
      return saved;
    });
    // Restock transition (0 -> >0): fan out back-in-stock notifications.
    if (wasOutOfStock && (body.stock !== undefined || variants !== null) && product.stock > 0) {
      await notifyBackInStock(product);
    }
    // Audit: list the top-level fields that actually changed in this save
    const changedFields = Object.keys(data).filter((k) => k !== "slug");
    void logAdmin(
      admin, "product.update", "Product", id,
      `Updated "${existing.name}"${changedFields.length ? ` — ${changedFields.join(", ")}` : ""}${variants !== null ? `; variant set synced (${variants.length})` : ""}`
    );
    return json({ product: serializeProduct(product) });
  } catch (error) {
    return serverError(error);
  }
}

// PATCH /api/admin/products/[id] — quick toggles (featured/status/stock) + per-variant stock
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();
    const { id } = await params;

    const existing = await db.product.findUnique({
      where: { id },
      select: { name: true, stock: true },
    });
    if (!existing) return notFound("Product not found");

    const body = await req.json();
    const data: Record<string, unknown> = {};
    if (body.featured !== undefined) data.featured = body.featured === true;
    if (body.status !== undefined && ["ACTIVE", "DRAFT", "ARCHIVED"].includes(body.status)) data.status = body.status;

    // Per-variant stock updates (quick restock): [{ id, stock }] — absolute values.
    // The product aggregate is recomputed afterwards.
    let variantStock: { id: string; stock: number }[] | null = null;
    if (Array.isArray(body.variantStock)) {
      if (body.variantStock.length === 0) return badRequest("variantStock cannot be empty");
      variantStock = [];
      for (const entry of body.variantStock) {
        const item = (entry ?? {}) as Record<string, unknown>;
        const variantId = String(item.id ?? "");
        const stock = Math.max(0, Math.round(Number(item.stock)));
        if (!variantId || !Number.isFinite(stock)) return badRequest("Invalid variant stock entry");
        variantStock.push({ id: variantId, stock });
      }
      // Validate ids belong to this product BEFORE mutating anything
      const owned = await db.productVariant.findMany({ where: { productId: id }, select: { id: true } });
      const ownedIds = new Set(owned.map((v) => v.id));
      if (variantStock.some((v) => !ownedIds.has(v.id))) {
        return badRequest("Variant not found for this product");
      }
    }

    if (body.stock !== undefined) {
      // Direct stock sets are ignored for variant products — the aggregate is derived
      const activeCount = await db.productVariant.count({ where: { productId: id, active: true } });
      if (activeCount === 0) data.stock = Math.max(0, Number(body.stock) || 0);
    }
    const lowStockThreshold = parseLowStockThreshold(body.lowStockThreshold);
    if (lowStockThreshold === "invalid") return badRequest("Low-stock threshold must be a whole number of 0 or more");
    if (lowStockThreshold !== null) data.lowStockThreshold = lowStockThreshold;

    const wasOutOfStock = existing.stock <= 0;
    const product = await db.$transaction(async (tx) => {
      if (variantStock) {
        for (const entry of variantStock) {
          await tx.productVariant.update({ where: { id: entry.id }, data: { stock: entry.stock } });
        }
        const agg = await tx.productVariant.aggregate({
          where: { productId: id, active: true },
          _sum: { stock: true },
        });
        data.stock = agg._sum.stock ?? 0;
      }
      return tx.product.update({ where: { id }, data, include: productInclude });
    });
    // Restock transition (0 -> >0): fan out back-in-stock notifications.
    if (wasOutOfStock && (body.stock !== undefined || variantStock !== null) && product.stock > 0) {
      await notifyBackInStock(product);
    }
    // Audit: quick-toggle / restock summary
    const patches: string[] = [];
    if (variantStock) patches.push(`restocked ${variantStock.length} variant(s)`);
    if (body.stock !== undefined) patches.push(`stock ${existing.stock} → ${product.stock}`);
    if (body.featured !== undefined) patches.push(`featured ${body.featured === true}`);
    if (body.status !== undefined) patches.push(`status ${body.status}`);
    if (lowStockThreshold !== null && lowStockThreshold !== "invalid") patches.push(`low-stock threshold ${lowStockThreshold}`);
    void logAdmin(
      admin, variantStock ? "variant.restock" : "product.update", "Product", id,
      `${variantStock ? "Restocked" : "Updated"} "${existing.name}"${patches.length ? ` — ${patches.join(", ")}` : ""}`
    );
    return json({ product: serializeProduct(product) });
  } catch (error) {
    return serverError(error);
  }
}

// DELETE /api/admin/products/[id]
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();
    const { id } = await params;

    const inOrders = await db.orderItem.count({ where: { productId: id }, take: 1 });
    if (inOrders > 0) {
      // Product has order history — archive instead of delete to keep order integrity
      await db.product.update({ where: { id }, data: { status: "ARCHIVED", featured: false } });
      void logAdmin(admin, "product.archive", "Product", id, `Archived "${(await db.product.findUnique({ where: { id }, select: { name: true } }))?.name ?? id}" (has order history)`);
      return json({ ok: true, archived: true });
    }

    const doomed = await db.product.findUnique({ where: { id }, select: { name: true } });
    await db.cartItem.deleteMany({ where: { productId: id } });
    await db.wishlistItem.deleteMany({ where: { productId: id } });
    await db.review.deleteMany({ where: { productId: id } });
    await db.product.delete({ where: { id } });
    void logAdmin(admin, "product.delete", "Product", id, `Deleted "${doomed?.name ?? id}"`);
    return json({ ok: true, archived: false });
  } catch (error) {
    return serverError(error);
  }
}
