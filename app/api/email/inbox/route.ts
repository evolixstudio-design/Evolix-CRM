import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError, AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { listInbox, syncMailbox } from "@/lib/services/email/mailbox.service";

export const dynamic = "force-dynamic";
const query = z.object({ leadId: z.uuid().optional(), cursor: z.uuid().optional() });
export async function GET(req: Request) {
  try {
    await requireCoFounder(undefined, req);
    const params = query.parse(Object.fromEntries(new URL(req.url).searchParams));
    const results = await listInbox(params);
    const messages = results.slice(0, 25);
    return NextResponse.json({ success: true, data: { messages, nextCursor: results.length > 25 ? messages[messages.length - 1].id : null } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return handleApiError(error); }
}
export async function POST(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req); assertSameOrigin(req);
    const raw = await readBoundedJson(req, 1000).catch(() => { throw AppError.badRequest("Invalid sync request."); });
    const input = z.object({ older: z.boolean().default(false) }).strict().parse(raw);
    return NextResponse.json({ success: true, data: await syncMailbox(user.id, input.older) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return handleApiError(error); }
}
