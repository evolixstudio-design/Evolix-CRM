import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import { listCredentials, createCredential } from "@/lib/services/credential.service";
import { credentialQuerySchema, credentialCreateSchema } from "@/lib/validation/credential";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const { searchParams } = new URL(req.url);
    const rawQuery: Record<string, any> = {};
    searchParams.forEach((val, key) => {
      rawQuery[key] = val;
    });

    const parsedQuery = credentialQuerySchema.safeParse(rawQuery);
    if (!parsedQuery.success) {
      throw AppError.unprocessableEntity(
        "Invalid query parameters",
        parsedQuery.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const result = await listCredentials(user, parsedQuery.data);

    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    assertSameOrigin(req);
    const body = await req.json();
    const validation = credentialCreateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid credential parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const credential = await createCredential(user, validation.data);

    return NextResponse.json(
      {
        success: true,
        data: credential,
        message: "Credential registered successfully.",
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
