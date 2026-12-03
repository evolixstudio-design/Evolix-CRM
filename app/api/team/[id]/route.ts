import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getTeamMemberById, updateTeamMemberInfo } from "@/lib/services/team.service";
import { teamMemberUpdateSchema } from "@/lib/validation/team";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder();
    const member = await getTeamMemberById(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: member,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder();
    assertSameOrigin(req);const body = await readBoundedJson(req,10000);
    const validation = teamMemberUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid team member update payload",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updatedMember = await updateTeamMemberInfo(user, (await params).id, validation.data);

    return NextResponse.json({
      success: true,
      data: updatedMember,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
