import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";

export interface AuthoritativeCallRecording {
  id: string;
  leadId: string;
  sourceType: "ATTACHMENT" | "ACTIVITY_CALL" | "AUTHORIZED_TEST_FIXTURE";
  fileName: string;
  audioUrl: string;
  durationSeconds?: number;
  createdAt: string;
  isTestFixture: boolean;
  metadata?: Record<string, any>;
}

/**
 * Registry of permitted test fixtures in non-production environments.
 * Each fixture is bound to specific lead identifiers or matching keywords to prevent cross-lead leakage.
 */
const TEST_FIXTURE_REGISTRY: Record<
  string,
  {
    name: string;
    description: string;
    leadKeywordMatches: string[];
    audioUrl: string;
    durationSeconds: number;
  }
> = {
  "fixture:english-call-1": {
    name: "Consented English Discovery Call (Dr. Mehta - Dental Automation)",
    description: "Clinic automation discovery call for Dr. Ananya Mehta (Mehta Dental Clinics Mumbai)",
    leadKeywordMatches: ["dr. ananya mehta", "ananya mehta", "mehta dental", "dental clinic"],
    audioUrl: "fixture:english-call-1",
    durationSeconds: 18.5,
  },
  "fixture:hinglish-call-1": {
    name: "Consented Hinglish Call (Vikram - Real Estate UI Redesign)",
    description: "Website UI redesign dialogue with Vikram (Real Estate Consultancy)",
    leadKeywordMatches: ["vikram", "real estate", "consultancy", "realty"],
    audioUrl: "fixture:hinglish-call-1",
    durationSeconds: 19.8,
  },
  "fixture:hindi-call-1": {
    name: "Consented Hindi Discovery Call (Rahul - Garments Wholesale B2B)",
    description: "E-commerce & inventory portal discovery with Rahul (Surat Garments Wholesale)",
    leadKeywordMatches: ["rahul", "garments", "wholesale", "surat"],
    audioUrl: "fixture:hindi-call-1",
    durationSeconds: 24.1,
  },
  "fixture:poor-audio-1": {
    name: "Consented Noisy / Low Confidence Call (Stress Test)",
    description: "Acoustic stress test with 35% background traffic noise",
    leadKeywordMatches: ["stress test", "noisy", "poor audio", "test lead"],
    audioUrl: "fixture:poor-audio-1",
    durationSeconds: 12.3,
  },
  "fixture:longer-call-1": {
    name: "Consented Enterprise ERP Discovery Call (Mr. Singhania - Manufacturing)",
    description: "Extended manufacturing ERP discovery call with Mr. Singhania",
    leadKeywordMatches: ["singhania", "manufacturing erp", "erp", "enterprise discovery"],
    audioUrl: "fixture:longer-call-1",
    durationSeconds: 116.6,
  },
  "fixture:fast-call-1": {
    name: "Consented Fast Speech Call (Priya - Rapid Delivery MVP)",
    description: "Fast-paced Hinglish discovery call for 10-minute grocery delivery app",
    leadKeywordMatches: ["priya", "grocery", "delivery app", "quick delivery"],
    audioUrl: "fixture:fast-call-1",
    durationSeconds: 15.2,
  },
  "fixture:accent-call-1": {
    name: "Consented Indian Accent Call (Karthik - Retail Analytics SaaS)",
    description: "South Indian regional accent discussion on PostgreSQL cloud analytics",
    leadKeywordMatches: ["karthik", "analytics", "bengaluru", "retail store"],
    audioUrl: "fixture:accent-call-1",
    durationSeconds: 18.0,
  },
  "fixture:numbers-call-1": {
    name: "Consented Precision Numbers & GST Call (Anand - Logistics)",
    description: "Contract values, 18% GST, milestone advances, and 45-day deadline",
    leadKeywordMatches: ["anand", "logistics", "gst", "contract"],
    audioUrl: "fixture:numbers-call-1",
    durationSeconds: 18.2,
  },
  "fixture:interrupt-call-1": {
    name: "Consented Conversational Interruptions Call (Deepak - Hotel Engine)",
    description: "Dynamic pricing and reservation engine scope refinement dialogue",
    leadKeywordMatches: ["deepak", "hotel", "booking engine", "reservation"],
    audioUrl: "fixture:interrupt-call-1",
    durationSeconds: 14.8,
  },
  "fixture:phone-call-1": {
    name: "Consented GSM / Phone Line Simulation Call (Suresh - Auto Parts)",
    description: "Bandwidth-constrained telephone audio with warehouse background",
    leadKeywordMatches: ["suresh", "auto parts", "automobile", "spare parts"],
    audioUrl: "fixture:phone-call-1",
    durationSeconds: 16.5,
  },
};

export class CallRecordingService {
  /**
   * Determine if test fixtures are enabled in the current environment.
   * STRICT SECURITY: Test fixtures are NEVER permitted in production unless explicitly overridden by test flag.
   */
  public static areTestFixturesAllowed(): boolean {
    const isProd = process.env.NODE_ENV === "production";
    const allowOverride = process.env.ALLOW_AI_TEST_FIXTURES === "true";
    return !isProd || allowOverride;
  }

  /**
   * Retrieves all recordings authoritatively associated with a given lead.
   */
  public static async getRecordingsForLead(leadId: string): Promise<AuthoritativeCallRecording[]> {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        name: true,
        companyName: true,
      },
    });

    if (!lead) {
      throw AppError.notFound("Lead not found.");
    }

    const recordings: AuthoritativeCallRecording[] = [];

    // 1. Check audio NoteAttachments for this lead
    const audioAttachments = await prisma.noteAttachment.findMany({
      where: {
        entityType: "LEAD",
        entityId: leadId,
      },
      orderBy: { createdAt: "desc" },
    });

    for (const att of audioAttachments) {
      const isAudio =
        (att.fileType && att.fileType.toLowerCase().startsWith("audio/")) ||
        att.fileName.toLowerCase().endsWith(".wav") ||
        att.fileName.toLowerCase().endsWith(".mp3") ||
        att.fileName.toLowerCase().endsWith(".m4a") ||
        att.fileName.toLowerCase().endsWith(".ogg");

      if (isAudio) {
        recordings.push({
          id: att.id,
          leadId,
          sourceType: "ATTACHMENT",
          fileName: att.fileName,
          audioUrl: att.fileUrl,
          createdAt: att.createdAt.toISOString(),
          isTestFixture: false,
          metadata: {
            fileSize: att.fileSize,
            fileType: att.fileType,
          },
        });
      }
    }

    // 2. Check LeadActivity with type CALL containing recording metadata
    const callActivities = await prisma.leadActivity.findMany({
      where: {
        leadId,
        type: "CALL",
      },
      orderBy: { createdAt: "desc" },
    });

    for (const act of callActivities) {
      const meta = (act.metadata as Record<string, any>) || {};
      const recordingUrl = meta.recordingUrl || meta.audioUrl || meta.callAudioUrl;
      if (recordingUrl && typeof recordingUrl === "string") {
        recordings.push({
          id: act.id,
          leadId,
          sourceType: "ACTIVITY_CALL",
          fileName: `Call Recording - ${new Date(act.createdAt).toLocaleDateString()}`,
          audioUrl: recordingUrl,
          durationSeconds: typeof meta.duration === "number" ? meta.duration : undefined,
          createdAt: act.createdAt.toISOString(),
          isTestFixture: false,
          metadata: meta,
        });
      }
    }

    // 3. In non-production or test environments, attach only the permitted test fixture for this specific lead
    if (this.areTestFixturesAllowed()) {
      const leadSearchString = `${lead.name} ${lead.companyName || ""}`.toLowerCase();

      for (const [fixtureKey, fixtureConfig] of Object.entries(TEST_FIXTURE_REGISTRY)) {
        const matchesLead = fixtureConfig.leadKeywordMatches.some((keyword) =>
          leadSearchString.includes(keyword.toLowerCase())
        );

        if (matchesLead) {
          recordings.push({
            id: fixtureKey,
            leadId,
            sourceType: "AUTHORIZED_TEST_FIXTURE",
            fileName: fixtureConfig.name,
            audioUrl: fixtureConfig.audioUrl,
            durationSeconds: fixtureConfig.durationSeconds,
            createdAt: new Date().toISOString(),
            isTestFixture: true,
            metadata: {
              description: fixtureConfig.description,
              fixtureKey,
            },
          });
        }
      }

    }

    return recordings;
  }

  /**
   * Validates server-side that a given recording ID authoritatively belongs to the specified lead.
   * Throws an explicit AppError if mismatched or unauthorized.
   */
  public static async validateRecordingAssociation(
    leadId: string,
    recordingId: string,
    claimedAudioUrl?: string
  ): Promise<AuthoritativeCallRecording> {
    if (!leadId || typeof leadId !== "string") {
      throw AppError.badRequest("leadId is required for recording validation.");
    }

    if (!recordingId || typeof recordingId !== "string") {
      throw AppError.badRequest("recordingId is required for recording validation.");
    }

    // 1. Fetch lead
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, name: true, companyName: true },
    });

    if (!lead) {
      throw AppError.notFound(`Lead ${leadId} not found.`);
    }

    // 2. Check if recordingId is an authorized test fixture
    if (recordingId.startsWith("fixture:")) {
      if (!this.areTestFixturesAllowed()) {
        throw AppError.forbidden("Test fixtures are strictly disabled in production environments.");
      }

      const fixture = TEST_FIXTURE_REGISTRY[recordingId];
      if (!fixture) {
        throw AppError.badRequest(`Unrecognized test fixture: ${recordingId}`);
      }

      const leadSearchString = `${lead.name} ${lead.companyName || ""}`.toLowerCase();
      const matchesLead = fixture.leadKeywordMatches.some((kw) => leadSearchString.includes(kw.toLowerCase()));

      if (!matchesLead) {
        throw AppError.badRequest(
          `DATA_INTEGRITY_VIOLATION: Test fixture '${recordingId}' (${fixture.name}) is not authorized for lead '${lead.name}'. Cross-lead fixture contamination is strictly prohibited.`
        );
      }

      if (claimedAudioUrl && claimedAudioUrl !== fixture.audioUrl) {
        throw AppError.badRequest(
          `DATA_INTEGRITY_VIOLATION: Claimed audioUrl '${claimedAudioUrl}' does not match authoritative fixture URL '${fixture.audioUrl}'.`
        );
      }

      return {
        id: recordingId,
        leadId,
        sourceType: "AUTHORIZED_TEST_FIXTURE",
        fileName: fixture.name,
        audioUrl: fixture.audioUrl,
        durationSeconds: fixture.durationSeconds,
        createdAt: new Date().toISOString(),
        isTestFixture: true,
      };
    }

    // 3. Validate UUID format before database querying
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recordingId);
    if (!isUuid) {
      throw AppError.badRequest(
        `DATA_INTEGRITY_VIOLATION: Recording ID '${recordingId}' is neither an authorized test fixture nor a valid recording identifier.`
      );
    }

    // 4. Check NoteAttachment
    const attachment = await prisma.noteAttachment.findUnique({
      where: { id: recordingId },
    });

    if (attachment) {
      if (attachment.entityType !== "LEAD" || attachment.entityId !== leadId) {
        throw AppError.badRequest(
          `DATA_INTEGRITY_VIOLATION: Audio attachment '${recordingId}' belongs to ${attachment.entityType} '${attachment.entityId}', not lead '${leadId}'. Cross-record recording access is prohibited.`
        );
      }

      if (claimedAudioUrl && claimedAudioUrl !== attachment.fileUrl) {
        throw AppError.badRequest(
          "DATA_INTEGRITY_VIOLATION: Submitted audioUrl does not match the authoritative attachment file URL."
        );
      }

      return {
        id: attachment.id,
        leadId,
        sourceType: "ATTACHMENT",
        fileName: attachment.fileName,
        audioUrl: attachment.fileUrl,
        createdAt: attachment.createdAt.toISOString(),
        isTestFixture: false,
        metadata: {
          fileSize: attachment.fileSize,
          fileType: attachment.fileType,
        },
      };
    }

    // 4. Check LeadActivity
    const activity = await prisma.leadActivity.findUnique({
      where: { id: recordingId },
    });

    if (activity) {
      if (activity.leadId !== leadId) {
        throw AppError.badRequest(
          `DATA_INTEGRITY_VIOLATION: Call activity '${recordingId}' belongs to lead '${activity.leadId}', not lead '${leadId}'. Cross-lead recording access is prohibited.`
        );
      }

      const meta = (activity.metadata as Record<string, any>) || {};
      const recordingUrl = meta.recordingUrl || meta.audioUrl || meta.callAudioUrl;

      if (!recordingUrl) {
        throw AppError.badRequest(`Activity '${recordingId}' does not contain an associated audio recording.`);
      }

      if (claimedAudioUrl && claimedAudioUrl !== recordingUrl) {
        throw AppError.badRequest(
          "DATA_INTEGRITY_VIOLATION: Submitted audioUrl does not match the authoritative activity recording URL."
        );
      }

      return {
        id: activity.id,
        leadId,
        sourceType: "ACTIVITY_CALL",
        fileName: `Call Recording - ${new Date(activity.createdAt).toLocaleDateString()}`,
        audioUrl: recordingUrl,
        durationSeconds: typeof meta.duration === "number" ? meta.duration : undefined,
        createdAt: activity.createdAt.toISOString(),
        isTestFixture: false,
        metadata: meta,
      };
    }

    throw AppError.notFound(
      `Recording '${recordingId}' was not found in lead attachments, call activities, or authorized fixtures.`
    );
  }
}
