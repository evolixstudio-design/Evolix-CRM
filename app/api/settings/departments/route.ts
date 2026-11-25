import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { listDepartments, upsertDepartment, upsertDepartmentMember } from "@/lib/services/settings.service";
import { departmentMemberUpsertSchema, departmentUpsertSchema } from "@/lib/validation/settings";
import { AppError, handleApiError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireCoFounder(undefined, req);
    const { searchParams } = new URL(req.url);
    const departments = await listDepartments(searchParams.get("includeInactive") === "true");
    return NextResponse.json({ success: true, data: departments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req, "Department changes must originate from this application.");

    let body: unknown;
    try {
      body = await readBoundedJson(req, 16 * 1024);
    } catch {
      throw AppError.badRequest("Expected valid JSON payload.");
    }

    const payload = body as Record<string, unknown>;
    if (typeof payload.departmentId === "string" && payload.userId) {
      const parsedMember = departmentMemberUpsertSchema.safeParse(payload);
      if (!parsedMember.success) {
        throw AppError.unprocessableEntity(
          "Invalid department member fields",
          parsedMember.error.flatten().fieldErrors as Record<string, string[]>
        );
      }
      const member = await upsertDepartmentMember(user, payload.departmentId, parsedMember.data);
      return NextResponse.json({ success: true, data: member }, { status: 201 });
    }

    const parsed = departmentUpsertSchema.safeParse(payload);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid department fields",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const saved = await upsertDepartment(
      user,
      typeof payload.id === "string" ? payload.id : null,
      parsed.data
    );
    return NextResponse.json({ success: true, data: saved }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request) {
  return POST(req);
}
