import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { handleApiError, AppError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";
import { aiJobCreateSchema, callSummaryPayloadSchema } from "@/lib/validation/ai";
import { isPrivateOrReservedIP } from "@/lib/utils/ssrf-guard";
import dnsPromises from "dns/promises";
import net from "net";
import { prisma } from "@/lib/db/prisma";
import { CallRecordingService } from "@/lib/services/call-recording.service";

export const dynamic = "force-dynamic";

/**
 * Validates audio URLs against SSRF vectors (loopback, RFC1918, cloud metadata)
 */
async function validateAudioUrlSsrf(audioUrl: string): Promise<void> {
  // Allow test fixtures and data URIs
  if (audioUrl.startsWith("fixture:") || audioUrl.startsWith("data:audio/")) {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(audioUrl);
  } catch {
    throw AppError.badRequest("Invalid audioUrl: Must be a valid URL or fixture identifier.");
  }

  // Enforce HTTPS
  if (parsed.protocol !== "https:") {
    throw AppError.badRequest("Insecure audio URL: Only HTTPS URLs are permitted for call recordings.");
  }

  const hostname = parsed.hostname;

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIP(hostname)) {
      throw AppError.badRequest(`SSRF Blocked: Audio URL host ${hostname} is in a private, loopback, or cloud metadata range.`);
    }
  } else {
    // Resolve DNS and check all records
    try {
      const records = await dnsPromises.lookup(hostname, { all: true });
      if (!records || records.length === 0) {
        throw AppError.badRequest(`DNS resolution failed for audio host: ${hostname}`);
      }
      for (const rec of records) {
        if (isPrivateOrReservedIP(rec.address)) {
          throw AppError.badRequest(`SSRF Blocked: Audio URL host ${hostname} resolved to restricted IP ${rec.address}.`);
        }
      }
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw AppError.badRequest(`Failed to verify audio host safety: ${err.message}`);
    }
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth();

    const body = await req.json();
    const validation = aiJobCreateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid AI job request parameters.",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const { taskType, payload, idempotencyKey } = validation.data;

    // Feature-specific permission and payload enrichment
    if (taskType === "LEAD_SUMMARY") {
      const leadId = payload.leadId;
      if (!leadId || typeof leadId !== "string") {
        throw AppError.badRequest("Missing required leadId parameter in payload.");
      }

      // Check lead existence and fetch verified lead data
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        select: {
          id: true,
          name: true,
          companyName: true,
          email: true,
          phone: true,
          source: true,
          service: true,
          status: true,
          priority: true,
          estimatedValue: true,
          notes: true,
          assignedToId: true,
          activities: {
            orderBy: { createdAt: "desc" },
            take: 10,
            select: {
              type: true,
              content: true,
              createdAt: true,
            },
          },
        },
      });

      if (!lead) {
        throw AppError.notFound("Referenced lead not found.");
      }

      // Authorization guard: Employees/interns can only request summaries for leads assigned to them unless Co-Founder
      if (user.role !== "CO_FOUNDER" && lead.assignedToId !== user.id) {
        throw AppError.forbidden("Access denied: You are not assigned to this lead.");
      }

      // Enrich payload with authoritative server-side lead details
      payload.leadDetails = {
        name: lead.name,
        companyName: lead.companyName,
        email: lead.email,
        phone: lead.phone,
        source: lead.source,
        service: lead.service,
        status: lead.status,
        priority: lead.priority,
        estimatedValue: lead.estimatedValue,
        notes: lead.notes,
        recentActivities: lead.activities,
      };
    } else if (taskType === "CALL_SUMMARY") {
      const callValidation = callSummaryPayloadSchema.safeParse(payload);
      if (!callValidation.success) {
        throw AppError.unprocessableEntity(
          "Invalid call summary payload parameters.",
          callValidation.error.flatten().fieldErrors as Record<string, string[]>
        );
      }

      const { leadId, recordingId, audioUrl, activityId, consentObtained } = callValidation.data;

      // Zero-Retention / Privacy requirement: Participant consent must be affirmative
      if (consentObtained !== true) {
        throw AppError.badRequest("Call intelligence requires explicit participant recording and transcription consent.");
      }

      // Check lead existence and permissions
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        select: {
          id: true,
          name: true,
          companyName: true,
          phone: true,
          service: true,
          status: true,
          assignedToId: true,
        },
      });

      if (!lead) {
        throw AppError.notFound("Referenced lead not found.");
      }

      if (user.role !== "CO_FOUNDER" && lead.assignedToId !== user.id) {
        throw AppError.forbidden("Access denied: You are not assigned to this lead.");
      }

      // STRICT DATA INTEGRITY VALIDATION:
      // Authoritatively verify that recordingId belongs to this specific lead!
      const verifiedRecording = await CallRecordingService.validateRecordingAssociation(
        leadId,
        recordingId,
        audioUrl
      );

      // SSRF verification on authoritative audio source URL
      await validateAudioUrlSsrf(verifiedRecording.audioUrl);

      // Fetch activity context if linked to an existing call activity
      let activityDetails: Record<string, any> | null = null;
      const targetActId = activityId || (verifiedRecording.sourceType === "ACTIVITY_CALL" ? verifiedRecording.id : undefined);
      if (targetActId) {
        const activity = await prisma.leadActivity.findUnique({
          where: { id: targetActId },
          select: { id: true, leadId: true, type: true, content: true, metadata: true, createdAt: true },
        });

        if (activity && activity.leadId === leadId) {
          activityDetails = {
            id: activity.id,
            type: activity.type,
            content: activity.content,
            metadata: activity.metadata,
            createdAt: activity.createdAt,
          };
        }
      }

      // Enrich payload with authoritative context and immutable associations
      payload.leadId = leadId;
      payload.recordingId = verifiedRecording.id;
      payload.audioUrl = verifiedRecording.audioUrl;
      payload.sourceType = verifiedRecording.sourceType;
      payload.isTestFixture = verifiedRecording.isTestFixture;
      payload.leadDetails = {
        name: lead.name,
        companyName: lead.companyName,
        phone: lead.phone,
        service: lead.service,
        status: lead.status,
      };
      payload.activityDetails = activityDetails;
      payload.consentVerifiedBy = user.id;
      payload.consentTimestamp = new Date().toISOString();
      payload.associationVerifiedAt = new Date().toISOString();
    }

    const job = await AiService.createJob(
      {
        taskType,
        payload,
        idempotencyKey,
      },
      user.id
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          id: job.id,
          taskType: job.taskType,
          status: job.status,
          createdAt: job.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

