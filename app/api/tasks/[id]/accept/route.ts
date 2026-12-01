import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { acceptTask } from "@/lib/services/task.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(undefined, req);
    assertSameOrigin(req);

    const updatedTask = await acceptTask(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: updatedTask,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
