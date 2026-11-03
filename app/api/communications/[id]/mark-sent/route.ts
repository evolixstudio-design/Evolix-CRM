import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { markCommunicationSent } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser();
    const result = await markCommunicationSent(params.id, user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}
