import { NextRequest } from "next/server";
import { json, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { STALE_DAYS, loadStaleCartItems, groupStaleCarts } from "./helpers";

// GET /api/admin/abandoned-carts — stale carts (>7 days untouched) grouped per
// customer, sorted by cart value. Each row carries a per-item breakdown.
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();

    const items = await loadStaleCartItems();
    const carts = groupStaleCarts(items);

    return json({ staleDays: STALE_DAYS, carts });
  } catch (error) {
    return serverError(error);
  }
}
