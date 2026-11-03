import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { listMessageTemplates } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser();
    const data = await listMessageTemplates();
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}
