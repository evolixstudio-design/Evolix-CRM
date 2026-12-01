import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import { createSiteEnvironment } from "@/lib/services/site.service";
import { siteEnvironmentCreateSchema } from "@/lib/validation/site";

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
    const validation = siteEnvironmentCreateSchema.safeParse({
      ...body,
      siteId: (await params).id,
    });

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid environment parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const environment = await createSiteEnvironment(user, validation.data);

    return NextResponse.json(
      {
        success: true,
        data: environment,
        message: "Environment added successfully.",
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
