import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import {opportunityClassificationSchema} from "@/lib/validation/opportunity";
import { classifyOpportunity } from "@/lib/services/opportunity.service";
import {assertSameOrigin} from "@/lib/http/same-origin";
import {readBoundedJson} from "@/lib/http/read-bounded-json";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireCoFounder();
    assertSameOrigin(req);
    const body=opportunityClassificationSchema.parse(await readBoundedJson(req,6000));
    const result=await classifyOpportunity((await params).id,body,user.id);

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}
