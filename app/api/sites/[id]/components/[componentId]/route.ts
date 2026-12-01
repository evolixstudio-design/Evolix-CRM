import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  updateSiteComponent,
  deleteSiteComponent,
} from "@/lib/services/site.service";
import { siteComponentUpdateSchema } from "@/lib/validation/site";

export const dynamic = "force-dynamic";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; componentId: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    assertSameOrigin(req);
    const body = await req.json();
    const validation = siteComponentUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid component parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateSiteComponent(user, (await params).componentId, validation.data);

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Component updated successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; componentId: string }> }
) {
  try {
    assertSameOrigin(req);
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const deleted = await deleteSiteComponent(user, (await params).componentId);

    return NextResponse.json({
      success: true,
      data: deleted,
      message: "Component removed successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
