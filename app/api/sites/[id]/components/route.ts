import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import { createSiteComponent } from "@/lib/services/site.service";
import { siteComponentCreateSchema } from "@/lib/validation/site";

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
    const validation = siteComponentCreateSchema.safeParse({
      ...body,
      siteId: (await params).id,
    });

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid component parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const component = await createSiteComponent(user, validation.data);

    return NextResponse.json(
      {
        success: true,
        data: component,
        message: "Component registered successfully.",
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
