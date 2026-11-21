import { db } from "@/lib/db";

/**
 * In-app notification service.
 *
 * Writes rows to the Notification model (shown in the customer's notification
 * center / header bell). Always fire-and-forget safe: a failed notification
 * must NEVER break the business flow that triggered it.
 *
 * Types: ORDER | RETURN | STOCK | SYSTEM
 * link:  in-app hash route the customer is taken to when clicking
 *        (e.g. "/orders", "/track/<orderId>", "/product/<slug>")
 */

export type NotificationType = "ORDER" | "RETURN" | "STOCK" | "SYSTEM";

type NotifyInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
};

export async function notifyUser(input: NotifyInput): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link ?? null,
      },
    });
  } catch (error) {
    console.error("[notify] failed:", error);
  }
}

/** Fan-out the same notification to many users (e.g. back-in-stock alerts). */
export async function notifyMany(
  userIds: string[],
  input: Omit<NotifyInput, "userId">
): Promise<void> {
  if (!userIds.length) return;
  try {
    await db.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link ?? null,
      })),
    });
  } catch (error) {
    console.error("[notify:many] failed:", error);
  }
}
