import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getTeamMembers, createTeamMemberAccount } from "@/lib/services/team.service";
import { userCreateSchema } from "@/lib/validation/team";
import { handleApiError, AppError } from "@/lib/errors";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { assertSameOrigin } from "@/lib/http/same-origin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);

    const result = await getTeamMembers(user);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req, "Team account creation must originate from this application.");
    let body: unknown;
    try { body = await readBoundedJson(req, 16 * 1024); }
    catch { throw AppError.badRequest("Expected valid team account JSON within the permitted size."); }
    const validation = userCreateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid user input fields",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const member = await createTeamMemberAccount(user, validation.data);

    return NextResponse.json(
      {
        success: true,
        data: member,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
