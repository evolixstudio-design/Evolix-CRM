import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import {
  archiveBusinessRecord,
  listArchiveEntries,
  reverseFinancialRecord,
} from "@/lib/services/archive.service";
import { archiveRecordSchema, reverseFinancialRecordSchema } from "@/lib/validation/archive";
import { AppError, handleApiError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { ArchiveEntryStatus, EntityType } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    const { searchParams } = new URL(req.url);
    const entityType = searchParams.get("entityType") as EntityType | null;
    const status = searchParams.get("status") as ArchiveEntryStatus | null;
    const search = searchParams.get("search") || undefined;

    const result = await listArchiveEntries(user, {
      entityType: entityType || undefined,
      status: status || undefined,
      search,
    });
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req, "Archive actions must originate from this application.");

    let body: unknown;
    try {
      body = await readBoundedJson(req, 16 * 1024);
    } catch {
      throw AppError.badRequest("Expected valid JSON payload.");
    }

    const payload = body as Record<string, unknown>;
    if (payload.mode === "REVERSE") {
      const parsedReverse = reverseFinancialRecordSchema.safeParse(payload);
      if (!parsedReverse.success) {
        throw AppError.unprocessableEntity(
          "Invalid reversal payload",
          parsedReverse.error.flatten().fieldErrors as Record<string, string[]>
        );
      }
      const res = await reverseFinancialRecord(user, {
        entityType: parsedReverse.data.entityType as "PAYMENT" | "EXPENSE" | "INVOICE" | "QUOTATION",
        entityId: parsedReverse.data.entityId,
        reason: parsedReverse.data.reason,
      });
      return NextResponse.json({ success: true, data: res });
    }

    const parsed = archiveRecordSchema.safeParse(payload);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid archive payload",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const entry = await archiveBusinessRecord(user, parsed.data);
    return NextResponse.json({ success: true, data: entry });
  } catch (error) {
    return handleApiError(error);
  }
}
