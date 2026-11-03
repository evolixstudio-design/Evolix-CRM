import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { prepareCommunication } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();

    if (!body.recipientName) {
      return NextResponse.json(
        { success: false, error: "Recipient name is required" },
        { status: 400 }
      );
    }

    const result = await prepareCommunication({
      templateKey: body.templateKey,
      customBody: body.customBody,
      channel: body.channel,
      clientId: body.clientId,
      leadId: body.leadId,
      projectId: body.projectId,
      opportunityId: body.opportunityId,
      recipientName: body.recipientName,
      recipientPhone: body.recipientPhone,
      recipientEmail: body.recipientEmail,
      variables: body.variables,
      preparedById: user.id,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
