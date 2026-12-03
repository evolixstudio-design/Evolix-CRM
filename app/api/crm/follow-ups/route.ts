import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import {
  getTodayFollowUpsWorkArea,
  completeFollowUpWithOutcome,
  rescheduleFollowUp,
  createCrmFollowUp,
  FollowUpOutcome,
} from "@/lib/services/crm-followup.service";
import { crmFollowUpActionSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const { searchParams } = new URL(request.url);
    const ownerId = searchParams.get("ownerId");

    const data = await getTodayFollowUpsWorkArea(ownerId || "ALL");
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    assertSameOrigin(request);
    const body = await readBoundedJson(request,30000) as Record<string,unknown>;

    // Backward-compatible fallback when actionType omitted on completion
    const normalized = body.actionType
      ? body
      : { actionType: "COMPLETE", ...body };

    const parsed = crmFollowUpActionSchema.safeParse(normalized);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid follow-up action request.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const d = parsed.data;
    if (d.actionType === "COMPLETE") {
      const result = await completeFollowUpWithOutcome({
        followUpId: d.followUpId,
        outcome: d.outcome as FollowUpOutcome,
        notes: d.notes,
        customNextDate: d.customNextDate,
        noFollowUpNeeded:d.noFollowUpNeeded,
        customNextAction: d.customNextAction,
        newSalesStage: d.newSalesStage,
        actorUserId: authUser.id,
      });
      return NextResponse.json({ success: true, data: result });
    } else if (d.actionType === "RESCHEDULE") {
      const result = await rescheduleFollowUp({
        followUpId: d.followUpId,
        dueDate: d.dueDate,
        timeIST: d.timeIST,
        notes: d.notes,
        actorUserId: authUser.id,
      });
      return NextResponse.json({ success: true, data: result });
    } else {
      const result = await createCrmFollowUp({
        leadId: d.leadId,
        opportunityId: d.opportunityId || null,
        dueDate: d.dueDate,
        action: d.action,
        type: d.type,
        followUpMode: d.followUpMode,
        timeIST: d.timeIST,
        repeatDays: d.repeatDays,
        actorUserId: authUser.id,
      });
      return NextResponse.json({ success: true, data: result }, { status: 201 });
    }
  } catch (error) {
    return handleApiError(error);
  }
}
