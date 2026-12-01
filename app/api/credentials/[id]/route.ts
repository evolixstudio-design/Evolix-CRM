import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  getCredentialById,
  updateCredential,
  archiveCredential,
} from "@/lib/services/credential.service";
import { credentialUpdateSchema } from "@/lib/validation/credential";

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

    const credential = await getCredentialById(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: credential,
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
    const validation = credentialUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid update parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateCredential(user, (await params).id, validation.data);

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Credential updated successfully.",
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

    const archived = await archiveCredential(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: archived,
      message: "Credential archived successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
