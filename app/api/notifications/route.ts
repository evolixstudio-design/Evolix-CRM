import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import {
  getUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from "@/lib/services/notification.service";
import { handleApiError } from "@/lib/errors";
import { z } from 'zod';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';

const updateSchema = z.union([
  z.object({ notificationId: z.string().uuid() }).strict(),
  z.object({ markAll: z.literal(true) }).strict(),
]);
const headers = { 'Cache-Control': 'private, no-store' };

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuth();
    const result = await getUserNotifications(user);

    return NextResponse.json({
      success: true,
      data: result,
    }, { headers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth(undefined, req);
    assertSameOrigin(req);
    const body = updateSchema.parse(await readBoundedJson(req, 1000));

    let result;
    if ('markAll' in body) {
      result = await markAllNotificationsAsRead(user);
    } else {
      result = await markNotificationAsRead(user, body.notificationId);
    }

    return NextResponse.json({
      success: true,
      data: result,
    }, { headers });
  } catch (error) {
    return handleApiError(error);
  }
}
