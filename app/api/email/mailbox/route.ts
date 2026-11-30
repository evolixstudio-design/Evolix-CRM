import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError, AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { mailboxStatus, connectMailbox } from "@/lib/services/email/mailbox.service";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try { await requireCoFounder(undefined, req); return NextResponse.json({ success: true, data: await mailboxStatus() }, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return handleApiError(error); }
}
export async function POST(req: Request) {
  try {
    await requireCoFounder(undefined, req); assertSameOrigin(req);
    const body = await readBoundedJson(req, 20000).catch(() => { throw AppError.badRequest("Invalid mailbox settings."); });
    return NextResponse.json({ success: true, data: await connectMailbox(body) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return handleApiError(error); }
}
