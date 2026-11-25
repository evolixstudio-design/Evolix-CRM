import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions/guards";
import { prisma } from "@/lib/db/prisma";
import { pushSubscriptionSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const body = await request.json();
    const parsed = pushSubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity("Invalid Web Push subscription payload.");
    }

    const sub = await prisma.pushSubscription.upsert({
      where: { endpoint: parsed.data.endpoint },
      update: {
        userId: user.id,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent: request.headers.get("user-agent") || null,
      },
      create: {
        userId: user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent: request.headers.get("user-agent") || null,
      },
    });

    return NextResponse.json({ success: true, data: { id: sub.id } }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const body = await request.json().catch(() => ({}));
    if (body.endpoint) {
      await prisma.pushSubscription.deleteMany({
        where: { userId: user.id, endpoint: String(body.endpoint) },
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
