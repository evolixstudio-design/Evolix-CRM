import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { restoreBusinessRecord } from "@/lib/services/archive.service";
import { restoreRecordSchema } from "@/lib/validation/archive";
import { AppError, handleApiError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req, "Restore actions must originate from this application.");

    let body: unknown;
    try {
      body = await readBoundedJson(req, 16 * 1024);
    } catch {
      throw AppError.badRequest("Expected valid JSON payload.");
    }

    const parsed = restoreRecordSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid restore payload",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const restored = await restoreBusinessRecord(user, parsed.data);
    return NextResponse.json({ success: true, data: restored });
  } catch (error) {
    return handleApiError(error);
  }
}
