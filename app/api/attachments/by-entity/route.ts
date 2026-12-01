import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getAttachmentsByEntity } from "@/lib/services/attachment.service";
import { noteAttachmentQuerySchema } from "@/lib/validation/attachment";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(undefined, req);

    const { searchParams } = new URL(req.url);
    const queryObj = Object.fromEntries(searchParams.entries());

    const validation = noteAttachmentQuerySchema.safeParse(queryObj);
    if (!validation.success) {
      throw AppError.unprocessableEntity("Invalid query parameters.");
    }

    const attachments = await getAttachmentsByEntity(
      user,
      validation.data.entityType,
      validation.data.entityId,
    );

    return NextResponse.json({
      success: true,
      data: attachments,
      permissions: { userId: user.id, canDeleteAll: user.role === "CO_FOUNDER" },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
