import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { prepareCommunication } from "@/lib/services/communication.service";
import { communicationPrepareSchema } from "@/lib/validation/communication";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireUser(undefined, req);
    const body = communicationPrepareSchema.parse(await req.json());
    const result = await prepareCommunication({ ...body, preparedById: user.id });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
