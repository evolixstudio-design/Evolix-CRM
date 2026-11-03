import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireCoFounder } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { DEFAULT_TEMPLATES, ensureDefaultMessageTemplates } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET — List approved message templates
 */
export async function GET(req: NextRequest) {
  try {
    await requireAuth(undefined, req);
    await ensureDefaultMessageTemplates();

    const templates = await prisma.messageTemplate.findMany({
      where: { channel: "WHATSAPP", isActive: true },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      success: true,
      data: templates,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST — Seed or sync approved templates (Founder only)
 */
export async function POST(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);
    await ensureDefaultMessageTemplates();

    const templates = await prisma.messageTemplate.findMany({
      where: { channel: "WHATSAPP" },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      success: true,
      message: "Templates synchronized successfully.",
      data: templates,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

