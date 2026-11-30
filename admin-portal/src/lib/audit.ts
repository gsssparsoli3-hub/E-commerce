import { db } from "@/lib/db";

/**
 * Admin audit trail.
 *
 * Every admin mutation (and admin login) writes one AdminAuditLog row via
 * logAdminAction(). Writes are fire-and-forget with try/catch — a logging
 * failure must NEVER break the business mutation it describes.
 *
 * Action naming: "<entity>.<verb>" — e.g. "product.update", "order.refund",
 * "user.role_change", "admin.login", "cart.reminder".
 */

export type AuditInput = {
  adminId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: string | null;
};

export async function logAdminAction(input: AuditInput): Promise<void> {
  try {
    await db.adminAuditLog.create({
      data: {
        adminId: input.adminId,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        details: input.details ? input.details.slice(0, 500) : null,
      },
    });
  } catch (error) {
    console.error("[audit] failed to write audit log:", error);
  }
}

/** Convenience wrapper: log using the guard's SessionUser. */
export async function logAdmin(
  admin: { id: string; email: string },
  action: string,
  entity: string,
  entityId?: string | null,
  details?: string | null
): Promise<void> {
  return logAdminAction({ adminId: admin.id, action, entity, entityId, details });
}
