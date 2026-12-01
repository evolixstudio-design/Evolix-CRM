import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  grantCredentialAccess,
  revokeCredentialAccess,
} from "@/lib/services/credential.service";
import { credentialGrantAccessSchema } from "@/lib/validation/credential";

export const dynamic = "force-dynamic";

export async function POST(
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
    const validation = credentialGrantAccessSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid access grant parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const member = await grantCredentialAccess(user, (await params).id, {
      userId: validation.data.userId,
      role: validation.data.role,
      notes: validation.data.notes ?? null,
      expiresAt:validation.data.expiresAt,
    });

    return NextResponse.json({
      success: true,
      data: member,
      message: "Access granted successfully.",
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

    assertSameOrigin(req);
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      throw AppError.badRequest("Missing required query parameter: userId");
    }

    const result = await revokeCredentialAccess(user, (await params).id, userId);

    return NextResponse.json({
      success: true,
      data: result,
      message: "Access revoked successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
