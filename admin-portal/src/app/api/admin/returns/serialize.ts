import type { Prisma } from "@prisma/client";

// Shared constants + serializer for the admin returns API.

export const RETURN_WINDOW_DAYS = 7;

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

export const adminReturnInclude = {
  user: { select: { id: true, name: true, email: true } },
  order: { select: { id: true, orderNumber: true, paymentMethod: true, paymentStatus: true } },
  items: { include: { orderItem: { select: { name: true, image: true, price: true, quantity: true, productId: true, variantId: true, variantLabel: true } } } },
  events: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.ReturnRequestInclude;

type SerializableAdminReturn = {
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
  user: { id: string; name: string; email: string };
  order: { id: string; orderNumber: string; paymentMethod: string; paymentStatus: string };
  items: {
    id: string;
    orderItemId: string;
    quantity: number;
    amount: number;
    variantId: string;
    orderItem: { name: string; image: string; price: number; quantity: number; productId: string; variantId: string; variantLabel: string | null };
  }[];
  events: { id: string; status: string; note: string | null; createdBy: string | null; createdAt: Date }[];
};

/** Serialize a ReturnRequest (with user, order, items, events) for JSON — dates to ISO, paise kept as ints. */
export function serializeAdminReturn(ret: SerializableAdminReturn) {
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
    user: ret.user,
    order: ret.order,
    items: ret.items.map((it) => ({
      id: it.id,
      orderItemId: it.orderItemId,
      quantity: it.quantity,
      amount: it.amount,
      variantId: it.variantId,
      orderItem: {
        name: it.orderItem.name,
        image: it.orderItem.image,
        price: it.orderItem.price,
        quantity: it.orderItem.quantity,
        variantId: it.orderItem.variantId,
        variantLabel: it.orderItem.variantLabel,
      },
    })),
    events: ret.events,
  };
}
