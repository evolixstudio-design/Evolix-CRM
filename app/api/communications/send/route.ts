import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { sendCommunicationDirect } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();

    const result = await sendCommunicationDirect({
      communicationId: body.communicationId,
      prepareParams: body.prepareParams
        ? {
            templateKey: body.prepareParams.templateKey,
            customBody: body.prepareParams.customBody,
            channel: body.prepareParams.channel,
            clientId: body.prepareParams.clientId,
            leadId: body.prepareParams.leadId,
            projectId: body.prepareParams.projectId,
            opportunityId: body.prepareParams.opportunityId,
            recipientName: body.prepareParams.recipientName,
            recipientPhone: body.prepareParams.recipientPhone,
            recipientEmail: body.prepareParams.recipientEmail,
            variables: body.prepareParams.variables,
            preparedById: user.id,
          }
        : undefined,
      userId: user.id,
      instanceName: body.instanceName,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}
