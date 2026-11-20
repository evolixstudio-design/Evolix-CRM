import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { markCommunicationSent } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(undefined, req);
    const result = await markCommunicationSent((await params).id, user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}
