import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  updateSiteEnvironment,
  deleteSiteEnvironment,
} from "@/lib/services/site.service";
import { siteEnvironmentUpdateSchema } from "@/lib/validation/site";

export const dynamic = "force-dynamic";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; envId: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    assertSameOrigin(req);
    const body = await req.json();
    const validation = siteEnvironmentUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid environment parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateSiteEnvironment(user, (await params).envId, validation.data);

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Environment updated successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; envId: string }> }
) {
  try {
    assertSameOrigin(req);
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const deleted = await deleteSiteEnvironment(user, (await params).envId);

    return NextResponse.json({
      success: true,
      data: deleted,
      message: "Environment deleted successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
