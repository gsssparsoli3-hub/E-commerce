import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { json, badRequest, notFound, serverError, unauthorized, isValidId } from "@/lib/api-helpers";
import { requireUser } from "@/lib/auth";
import { returnInclude, serializeReturn } from "../serialize";

type Params = { params: Promise<{ id: string }> };

// PATCH /api/returns/[id] — customer cancels their own return request.
// Body: { action: "cancel" } — only while the return is still REQUESTED.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    if (!user) return unauthorized();

    const { id } = await params;
    if (!id || !isValidId(id)) return badRequest("Invalid return id");
    const body = await req.json().catch(() => ({}));
    if (body.action !== "cancel") return badRequest("Unsupported action");

    const ret = await db.returnRequest.findFirst({ where: { id, userId: user.id } });
    if (!ret) return notFound("Return request not found");
    if (ret.status !== "REQUESTED") {
      return badRequest("This return request is already being processed and can no longer be cancelled");
    }

    const updated = await db.$transaction(async (tx) => {
      const next = await tx.returnRequest.update({
        where: { id: ret.id },
        data: { status: "CANCELLED" },
        include: returnInclude,
      });
      await tx.returnEvent.create({
        data: {
          returnId: ret.id,
          status: "CANCELLED",
          note: "Return request cancelled by customer",
          createdBy: "customer",
        },
      });
      return next;
    });

    return json({ return: serializeReturn(updated) });
  } catch (error) {
    return serverError(error);
  }
}
