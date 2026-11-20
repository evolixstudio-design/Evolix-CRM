import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  getDomainById,
  updateDomainRecord,
  deleteDomainRecord,
} from "@/lib/services/site.service";
import { domainRecordUpdateSchema } from "@/lib/validation/site";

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

    const domain = await getDomainById(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: domain,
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

    const body = await req.json();
    const validation = domainRecordUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid domain parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateDomainRecord(user, (await params).id, validation.data);

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Domain updated successfully.",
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
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const deleted = await deleteDomainRecord(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: deleted,
      message: "Domain removed successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
