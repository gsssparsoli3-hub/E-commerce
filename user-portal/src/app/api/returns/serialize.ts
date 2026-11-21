import type { Prisma } from "@prisma/client";

// Shared constants + serializer for the customer-facing returns API.

/** Customers can request a return within N days of delivery. */
export const RETURN_WINDOW_DAYS = 7;

export const RETURN_REASONS = [
  "DAMAGED",
  "WRONG_ITEM",
  "NOT_AS_DESCRIBED",
  "SIZE_ISSUE",
  "QUALITY_ISSUE",
  "CHANGED_MIND",
  "OTHER",
] as const;

export const RETURN_STATUSES = [
  "REQUESTED",
  "APPROVED",
  "REJECTED",
  "PICKUP_SCHEDULED",
  "PICKED_UP",
  "REFUND_INITIATED",
  "REFUNDED",
  "CANCELLED",
] as const;

/** Statuses that do NOT block a new return request for the same order. */
export const NON_BLOCKING_RETURN_STATUSES = ["CANCELLED", "REJECTED"] as const;

export const returnInclude = {
  items: { include: { orderItem: { select: { name: true, image: true, price: true, quantity: true, variantLabel: true } } } },
  order: { select: { id: true, orderNumber: true } },
  events: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.ReturnRequestInclude;

type SerializableReturn = {
  id: string;
  orderId: string;
  userId: string;
  status: string;
  reason: string;
  comment: string | null;
  refundMode: string;
  refundAmount: number;
  adminNote: string | null;
  pickupDate: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  order: { id: string; orderNumber: string };
  items: {
    id: string;
    orderItemId: string;
    quantity: number;
    amount: number;
    variantId: string;
    orderItem: { name: string; image: string; price: number; quantity: number; variantLabel: string | null };
  }[];
  events: { id: string; status: string; note: string | null; createdBy: string | null; createdAt: Date }[];
};

/** Serialize a ReturnRequest (with items + events) for JSON — dates to ISO, paise kept as ints. */
export function serializeReturn(ret: SerializableReturn) {
  return {
    id: ret.id,
    orderId: ret.orderId,
    userId: ret.userId,
    status: ret.status,
    reason: ret.reason,
    comment: ret.comment,
    refundMode: ret.refundMode,
    refundAmount: ret.refundAmount,
    adminNote: ret.adminNote,
    pickupDate: ret.pickupDate?.toISOString() ?? null,
    refundedAt: ret.refundedAt?.toISOString() ?? null,
    createdAt: ret.createdAt.toISOString(),
    updatedAt: ret.updatedAt.toISOString(),
    order: ret.order,
    items: ret.items,
    events: ret.events,
  };
}
