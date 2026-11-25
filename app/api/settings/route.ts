import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import {
  getCompanySettings,
  listDepartments,
  listServiceCatalogue,
  listThirdPartyServices,
  resolveCoFounderDirectory,
  updateCompanySettings,
  updateUserOperatingTrack,
} from "@/lib/services/settings.service";
import { companySettingsUpdateSchema, userOperatingTrackUpdateSchema } from "@/lib/validation/settings";
import { AppError, handleApiError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("includeInactive") === "true";

    const [settings, directory, departments, services, thirdPartyServices, users] = await Promise.all([
      getCompanySettings(user),
      resolveCoFounderDirectory(),
      listDepartments(includeInactive),
      listServiceCatalogue(includeInactive),
      listThirdPartyServices(includeInactive),
      prisma.user.findMany({
        orderBy: [{ role: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          department: true,
          operatingTrack: true,
          designation: true,
          isActive: true,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        settings,
        coFounderDirectory: directory,
        departments,
        services,
        thirdPartyServices,
        users,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req, "Settings updates must originate from this application.");

    let body: unknown;
    try {
      body = await readBoundedJson(req, 32 * 1024);
    } catch {
      throw AppError.badRequest("Expected valid settings JSON payload.");
    }

    const payload = body as Record<string, unknown>;

    // Optional Co-Founder/User track update
    if (typeof payload.targetUserId === "string" && payload.targetUserId) {
      const parsedUserTrack = userOperatingTrackUpdateSchema.safeParse(payload);
      if (!parsedUserTrack.success) {
        throw AppError.unprocessableEntity(
          "Invalid user track fields",
          parsedUserTrack.error.flatten().fieldErrors as Record<string, string[]>
        );
      }
      const updatedUser = await updateUserOperatingTrack(user, payload.targetUserId, parsedUserTrack.data);
      return NextResponse.json({ success: true, data: updatedUser });
    }

    const parsed = companySettingsUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid company settings fields",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateCompanySettings(user, parsed.data);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
