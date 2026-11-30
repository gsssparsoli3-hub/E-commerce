import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { json, forbidden, serverError } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";

// GET /api/admin/audit-logs — newest entries (desc) with filters + facets for
// the filter dropdowns. take is capped at 200 rows per page; a "peek" row is
// fetched to know whether more pages exist (Load more / "no more rows").
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) return forbidden();

    const sp = req.nextUrl.searchParams;
    const take = Math.min(200, Math.max(1, Number(sp.get("take")) || 200));
    const skip = Math.max(0, Number(sp.get("skip")) || 0);
    const action = sp.get("action")?.trim() ?? "";
    const entity = sp.get("entity")?.trim() ?? "";
    const adminId = sp.get("adminId")?.trim() ?? "";
    const search = sp.get("search")?.trim() ?? "";

    const where: Prisma.AdminAuditLogWhereInput = {};
    if (action) where.action = action;
    if (entity) where.entity = entity;
    if (adminId) where.adminId = adminId;
    if (search) {
      where.OR = [
        { details: { contains: search, mode: "insensitive" } },
        { entityId: { contains: search, mode: "insensitive" } },
      ];
    }

    const [total, fetched, actionGroups, entityGroups, admins] = await Promise.all([
      db.adminAuditLog.count({ where }),
      db.adminAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: take + 1, // +1 peek row so the UI knows a next page exists
        include: { admin: { select: { id: true, name: true, email: true } } },
      }),
      db.adminAuditLog.groupBy({ by: ["action"], _count: { _all: true }, orderBy: { action: "asc" } }),
      db.adminAuditLog.groupBy({ by: ["entity"], _count: { _all: true }, orderBy: { entity: "asc" } }),
      db.user.findMany({
        where: { role: "ADMIN" },
        select: { id: true, name: true, email: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const hasMore = fetched.length > take;
    const entries = (hasMore ? fetched.slice(0, take) : fetched).map((e) => ({
      id: e.id,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      details: e.details,
      createdAt: e.createdAt.toISOString(),
      admin: e.admin,
    }));

    return json({
      entries,
      total,
      skip,
      hasMore,
      actions: actionGroups.map((g) => ({ value: g.action, count: g._count._all })),
      entities: entityGroups.map((g) => ({ value: g.entity, count: g._count._all })),
      admins,
    });
  } catch (error) {
    return serverError(error);
  }
}
