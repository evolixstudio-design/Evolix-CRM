import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { listProjectChangeRequests } from "@/lib/services/change-request.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const data = await listProjectChangeRequests((await params).id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}
