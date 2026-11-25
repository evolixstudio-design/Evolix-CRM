import { NextResponse } from "next/server";
import { requireAuth, requireCoFounder } from "@/lib/permissions";
import { listServiceCatalogue, upsertServiceCatalogueItem } from "@/lib/services/settings.service";
import { serviceCatalogueUpsertSchema } from "@/lib/validation/settings";
import { AppError, handleApiError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireAuth(undefined, req);
    const { searchParams } = new URL(req.url);
    const services = await listServiceCatalogue(searchParams.get("includeInactive") === "true");
    return NextResponse.json({ success: true, data: services });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req, "Service catalogue updates must originate from this application.");

    let body: unknown;
    try {
      body = await readBoundedJson(req, 32 * 1024);
    } catch {
      throw AppError.badRequest("Expected valid JSON payload.");
    }

    const payload = body as Record<string, unknown>;
    const parsed = serviceCatalogueUpsertSchema.safeParse(payload);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid service catalogue item",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const saved = await upsertServiceCatalogueItem(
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
