import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, notFound, serverError, unauthorized } from "@/lib/api-helpers";
import { requireUser } from "@/lib/auth";

/**
 * Back-in-stock alert subscriptions for a single product.
 *
 * Mounted as /api/products/[slug]/stock-alert (nested under the existing
 * [slug] dynamic segment — Next.js does not allow sibling dynamic segments
 * with different names, so a sibling [id] route is not an option here).
 * Like the product detail route, [slug] accepts either the slug or the id.
 */

type Params = { params: Promise<{ slug: string }> };

async function resolveProductId(slug: string): Promise<string | null> {
  const product = await db.product.findFirst({
    where: { OR: [{ slug }, { id: slug }] },
    select: { id: true, status: true },
  });
  if (!product || product.status !== "ACTIVE") return null;
  return product.id;
}

// GET /api/products/[slug]/stock-alert — is the signed-in user subscribed?
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized("Sign in to manage stock alerts");

    const { slug } = await params;
    const productId = await resolveProductId(slug);
    if (!productId) return notFound("Product not found");

    const alert = await db.backInStockAlert.findUnique({
      where: { userId_productId: { userId: user.id, productId } },
      select: { notifiedAt: true },
    });
    // A row with notifiedAt set was already fulfilled — it is not an active
    // subscription for the NEXT restock (POST re-arms it on demand).
    return json({ subscribed: alert !== null && alert.notifiedAt === null });
  } catch (error) {
    return serverError(error);
  }
}

// POST /api/products/[slug]/stock-alert — subscribe / re-arm the alert
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized("Sign in to get stock alerts");

    const { slug } = await params;
    const productId = await resolveProductId(slug);
    if (!productId) return notFound("Product not found");

    await db.backInStockAlert.upsert({
      where: { userId_productId: { userId: user.id, productId } },
      create: { userId: user.id, productId },
      // If the customer was already notified once, reset so they are alerted
      // about the NEXT restock too.
      update: { notifiedAt: null },
    });
    return json({ subscribed: true });
  } catch (error) {
    return serverError(error);
  }
}

// DELETE /api/products/[slug]/stock-alert — unsubscribe
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized("Sign in to manage stock alerts");

    const { slug } = await params;
    const productId = await resolveProductId(slug);
    if (!productId) return notFound("Product not found");

    // deleteMany is idempotent — no error when there is nothing to remove.
    await db.backInStockAlert.deleteMany({ where: { userId: user.id, productId } });
    return json({ subscribed: false });
  } catch (error) {
    return serverError(error);
  }
}
