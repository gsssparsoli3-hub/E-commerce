import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, notFound, serverError } from "@/lib/api-helpers";
import { serializeProduct, productInclude, variantSelect } from "@/lib/serializers";

// GET /api/products/[slug] — single product + related + reviews + frequently-bought-together (cached)
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    // Product ships its ACTIVE variants (ordered by position, contract fields only)
    const product = await db.product.findFirst({
      where: { OR: [{ slug }, { id: slug }] },
      include: { ...productInclude, variants: { where: { active: true }, orderBy: { position: "asc" }, select: variantSelect } },
    });
    if (!product || product.status !== "ACTIVE") return notFound("Product not found");

    // Fetch related + reviews + verified-purchase in parallel.
    // ("Frequently bought together" = top-2 of related by soldCount — the same
    // ordering — so it is derived below instead of a 5th duplicate query.)
    const [related, reviews, fbtReviews] = await Promise.all([
      db.product.findMany({
        where: { categoryId: product.categoryId, status: "ACTIVE", id: { not: product.id } },
        take: 4,
        orderBy: { soldCount: "desc" },
        include: productInclude,
      }),
      db.review.findMany({
        where: { productId: product.id, status: "PUBLISHED" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true, rating: true, title: true, comment: true, createdAt: true,
          userId: true,
          user: { select: { id: true, name: true } },
        },
        take: 50,
      }),
      // For verified-purchase: find which reviewers actually bought this product
      db.orderItem.findMany({
        where: {
          productId: product.id,
          order: { status: { in: ["DELIVERED", "SHIPPED", "CONFIRMED"] } },
        },
        select: { order: { select: { userId: true } } },
        distinct: ["orderId"],
      }),
    ]);

    // Build a set of user IDs who purchased this product (for verified-purchase badges)
    const verifiedUserIds = new Set(fbtReviews.map((oi) => oi.order.userId));

    // Frequently bought together — derived from the related set already fetched
    // (identical WHERE/orderBy; slicing avoids a 5th query on every PDP view).
    const frequentlyBought = related.slice(0, 2).map((p) => {
      const imgs = JSON.parse(p.images || "[]") as string[];
      return { id: p.id, name: p.name, slug: p.slug, price: p.price, mrp: p.mrp, image: imgs[0] ?? "" };
    });

    // NOTE: product detail is deliberately NOT served with s-maxage/SWR cache
    // headers — stock/price/variants must reflect admin edits and order-side
    // stock changes immediately (there is no shared cache to bust on update,
    // and Chromium's client-side SWR happily serves up-to-2-minute-old data).
    return json({
      product: serializeProduct(product),
      related: related.map(serializeProduct),
      reviews: reviews.map((r) => ({
        ...r,
        verifiedPurchase: verifiedUserIds.has(r.userId),
      })),
      frequentlyBought: frequentlyBought.map((p) => {
        const imgs = JSON.parse(p.images || "[]") as string[];
        return { id: p.id, name: p.name, slug: p.slug, price: p.price, mrp: p.mrp, image: imgs[0] ?? "" };
      }),
    });
  } catch (error) {
    return serverError(error);
  }
}
