import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { approveChangeRequest } from "@/lib/services/change-request.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireCoFounder();
    const result = await approveChangeRequest((await params).id, user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}
