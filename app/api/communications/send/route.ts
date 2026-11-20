import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { sendCommunicationDirect } from "@/lib/services/communication.service";
import { communicationSendSchema } from "@/lib/validation/communication";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireUser(undefined, req);
    const body = communicationSendSchema.parse(await req.json());
    const result = await sendCommunicationDirect({
      ...body,
      prepareParams: body.prepareParams ? { ...body.prepareParams, preparedById: user.id } : undefined,
      userId: user.id,
    });

    const unknown = result.status === "UNKNOWN_OUTCOME";
    const error = !result.success ? {
      code: unknown ? "DELIVERY_REQUIRES_REVIEW" : "DELIVERY_FAILED",
      message: unknown ? "Delivery outcome is unknown. Review provider status before retrying." : "The message was not sent. Review the communication status before trying again.",
    } : undefined;
    return NextResponse.json({ success: result.success, data: { ...result, error: error?.message }, ...(error ? { error } : {}) }, {
      status: result.success ? 200 : unknown ? 409 : 400,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
