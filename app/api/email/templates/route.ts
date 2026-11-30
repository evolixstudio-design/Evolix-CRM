import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { initializeDefaultEmailTemplates } from "@/lib/services/email/email.service";

export const dynamic = "force-dynamic";

/**
 * List Templates: GET /api/email/templates
 * Create Template: POST /api/email/templates
 */
export async function GET(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);


    const templates = await prisma.emailTemplate.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ success: true, data: templates });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);
    assertSameOrigin(req);
    const body: any = await readBoundedJson(req, 220000);

    const { name, slug, subject, htmlBody, textBody, category } = body;

    if (!name || !subject || (!htmlBody && !textBody)) {
      return NextResponse.json(
        { success: false, error: "Name, subject, and body content are required." },
        { status: 400 }
      );
    }

    const templateKey = slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_");

    const template = await prisma.emailTemplate.upsert({
      where: { key: templateKey },
      create: {
        name,
        key: templateKey,
        subject,
        htmlContent: htmlBody || textBody,
        textContent: textBody || htmlBody,
        category: category || "OUTREACH",
      },
      update: {
        name,
        subject,
        htmlContent: htmlBody || textBody,
        textContent: textBody || htmlBody,
        category: category || "OUTREACH",
      },
    });

    return NextResponse.json({ success: true, data: template });
  } catch (error) {
    return handleApiError(error);
  }
}
