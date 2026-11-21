import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { RETURN_STATUSES, adminReturnInclude, serializeAdminReturn } from "./serialize";

// GET /api/admin/returns — all return requests with filters + pagination.
// ?page=1&limit=15&status=&q=  (q matches order number or customer email)
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();

    const sp = req.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const limit = Math.min(100, Number(sp.get("limit")) || 15);
    const status = sp.get("status")?.trim() ?? "";
    const q = sp.get("q")?.trim() ?? "";

    const where: Record<string, unknown> = {};
    if (status) {
      if (!(RETURN_STATUSES as readonly string[]).includes(status)) {
        return badRequest("Invalid status filter");
      }
      where.status = status;
    }
    if (q) {
      where.OR = [
        { order: { orderNumber: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [total, returns, grouped] = await Promise.all([
      db.returnRequest.count({ where }),
      db.returnRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: adminReturnInclude,
      }),
      // status counts across ALL returns (chips stay stable while filtering/searching)
      db.returnRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);

    const counts: Record<string, number> = {};
    for (const g of grouped) counts[g.status] = g._count._all;

    return json({
      returns: returns.map(serializeAdminReturn),
      total,
      page,
      pageCount: Math.ceil(total / limit),
      counts,
    });
  } catch (error) {
    return serverError(error);
  }
}
