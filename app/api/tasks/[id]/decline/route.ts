import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { declineTask } from "@/lib/services/task.service";
import { taskDeclineSchema } from "@/lib/validation/task";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(undefined, req);
    assertSameOrigin(req);
    const body = await readBoundedJson(req, 4000);

    const validation = taskDeclineSchema.safeParse(body);
    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid decline payload",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updatedTask = await declineTask(user, (await params).id, validation.data.declineReason);

    return NextResponse.json({
      success: true,
      data: updatedTask,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
