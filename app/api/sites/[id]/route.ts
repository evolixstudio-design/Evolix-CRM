import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  getSiteById,
  updateSite,
  archiveSite,
} from "@/lib/services/site.service";
import { siteUpdateSchema } from "@/lib/validation/site";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const site = await getSiteById(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: site,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    assertSameOrigin(req);
    const body = await req.json();
    const validation = siteUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid update parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateSite(user, (await params).id, validation.data);

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Site updated successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const archived = await archiveSite(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: archived,
      message: "Site archived successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
