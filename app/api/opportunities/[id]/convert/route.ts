import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { convertOpportunity } from "@/lib/services/opportunity.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireCoFounder(undefined,req);
    assertSameOrigin(req);
    const result = await convertOpportunity((await params).id, user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}
