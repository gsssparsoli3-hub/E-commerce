import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, serverError, unauthorized, isValidId } from "@/lib/api-helpers";
import { requireUser } from "@/lib/auth";

// GET /api/notifications — my notifications + unread count
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized();

    const take = Math.min(100, Math.max(1, Number(req.nextUrl.searchParams.get("take")) || 50));

    const [notifications, unread] = await Promise.all([
      db.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take,
        select: {
          id: true, type: true, title: true, body: true,
          link: true, read: true, createdAt: true,
        },
      }),
      db.notification.count({ where: { userId: user.id, read: false } }),
    ]);

    return json({
      notifications: notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
      unread,
    });
  } catch (error) {
    return serverError(error);
  }
}

/**
 * PATCH /api/notifications — mark notifications as read.
 * body: { id: string } | { all: true }
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized();

    const body = await req.json().catch(() => ({}));

    if (body.all === true) {
      await db.notification.updateMany({
        where: { userId: user.id, read: false },
        data: { read: true },
      });
    } else if (typeof body.id === "string" && body.id) {
      if (!isValidId(body.id)) return badRequest("Invalid notification id");
      // updateMany with userId in the filter enforces ownership — a foreign or
      // unknown id matches 0 rows and gets a 404 (never a silent success).
      const updated = await db.notification.updateMany({
        where: { id: body.id, userId: user.id },
        data: { read: true },
      });
      if (updated.count === 0) return notFound("Notification not found");
    } else {
      return badRequest("Provide a notification id or all: true");
    }

    const unread = await db.notification.count({ where: { userId: user.id, read: false } });
    return json({ ok: true, unread });
  } catch (error) {
    return serverError(error);
  }
}
