/**
 * EVOLIX OS — SPRINT 8.3: HISTORICAL AI NOTE DATA INTEGRITY REMEDIATION SCRIPT
 * 
 * Scans historical LeadActivity records for cross-lead AI note contamination.
 * In dry-run mode (default), lists affected records and explanations.
 * In apply mode (--apply), flags records with audit metadata and visible warning headers
 * WITHOUT deleting or destroying historical data (Non-Destructive Remediation).
 */

import { prisma } from "../lib/prisma";

async function remediateHistoricalNotes() {
  const isApply = process.argv.includes("--apply");

  console.log("=================================================================");
  console.log("   EVOLIX OS — SPRINT 8.3: HISTORICAL NOTE AUDIT & REMEDIATION   ");
  console.log(`   MODE: ${isApply ? "APPLY (NON-DESTRUCTIVE AUDIT FLAGGING)" : "DRY RUN (REPORT ONLY)"}`);
  console.log("=================================================================\n");

  const activities = await prisma.leadActivity.findMany({
    where: {
      OR: [
        { type: "CALL" },
        { content: { contains: "AI CALL INTELLIGENCE", mode: "insensitive" } },
        { content: { contains: "Call Intelligence", mode: "insensitive" } },
        { content: { contains: "AI Summary", mode: "insensitive" } },
      ],
    },
    include: {
      lead: {
        select: { id: true, name: true, companyName: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  console.log(`Auditing ${activities.length} activity record(s)...\n`);

  const flaggedRecords: Array<{
    activityId: string;
    leadId: string;
    leadName: string;
    leadCompany: string | null;
    reason: string;
    snippet: string;
    existingMetadata: any;
  }> = [];

  for (const act of activities) {
    const meta = (act.metadata as Record<string, any>) || {};
    const content = act.content || "";
    let isContaminated = false;
    let reason = "";

    // 1. Check if metadata has aiJobId and check cross-lead association
    if (meta.aiJobId && typeof meta.aiJobId === "string") {
      const job = await prisma.aiJob.findUnique({
        where: { id: meta.aiJobId },
        select: { id: true, payload: true },
      });

      if (job && job.payload && typeof job.payload === "object") {
        const payloadLeadId = (job.payload as any).leadId;
        if (payloadLeadId && payloadLeadId !== act.leadId) {
          isContaminated = true;
          reason = `Referenced AI Job ${job.id} was created for lead ${payloadLeadId}, but activity is attached to lead ${act.leadId} (${act.lead.name})`;
        }
      }
    }

    // 2. Identify the specific Sprint 8.2 test contamination note (ba49c5df)
    // where Vikram's real-estate fixture was accidentally fed into Dr. Mehta's lead
    if (
      act.id === "ba49c5df-0f81-4cf7-9b73-3b072cd644ab" ||
      (content.includes("The call duration was recorded as 3 seconds with no substantive dialogue") &&
        content.includes("Dr. Ananya Mehta"))
    ) {
      isContaminated = true;
      reason = `Sprint 8.2 Test Artifact: Mismatched fixture (fixture:hinglish-call-1) selected during Dr. Ananya Mehta browser verification test before server-side association validation was implemented.`;
    }

    // 3. Semantic Domain Mismatch Check
    const isDentalLead =
      act.lead.name.toLowerCase().includes("mehta") ||
      (act.lead.companyName || "").toLowerCase().includes("dental");
    const mentionsRealEstate =
      content.toLowerCase().includes("real estate") ||
      content.toLowerCase().includes("vikram") ||
      content.toLowerCase().includes("property listing");

    if (isDentalLead && mentionsRealEstate) {
      isContaminated = true;
      reason = reason
        ? `${reason} + Semantic domain mismatch: Real estate intelligence attached to dental clinic lead`
        : `Semantic domain mismatch: Real estate intelligence attached to dental clinic lead (${act.lead.name})`;
    }

    if (isContaminated) {
      flaggedRecords.push({
        activityId: act.id,
        leadId: act.leadId,
        leadName: act.lead.name,
        leadCompany: act.lead.companyName,
        reason,
        snippet: content.substring(0, 120).replace(/\n/g, " "),
        existingMetadata: meta,
      });
    }
  }

  console.log(`Identified ${flaggedRecords.length} contaminated / suspect historical record(s):\n`);

  for (const item of flaggedRecords) {
    console.log(`- Activity ID: ${item.activityId}`);
    console.log(`  Lead: ${item.leadName} (${item.leadCompany || "No company"}) [${item.leadId}]`);
    console.log(`  Reason: ${item.reason}`);
    console.log(`  Content snippet: "${item.snippet}..."`);
    console.log(`-----------------------------------------------------------------`);
  }

  if (isApply && flaggedRecords.length > 0) {
    console.log("\nApplying non-destructive audit flags...");

    for (const item of flaggedRecords) {
      const existingAct = activities.find((a) => a.id === item.activityId)!;
      const alreadyFlagged = (existingAct.metadata as any)?.historicalIntegrityStatus === "SUSPECT_CROSS_LEAD_CONTAMINATION";

      if (alreadyFlagged) {
        console.log(`Activity ${item.activityId} already flagged. Skipping.`);
        continue;
      }

      const updatedMetadata = {
        ...item.existingMetadata,
        historicalIntegrityStatus: "SUSPECT_CROSS_LEAD_CONTAMINATION",
        remediationReason: item.reason,
        remediatedAt: new Date().toISOString(),
        remediatedBy: "SYSTEM_REMEDIATION_SCRIPT_SPRINT_8_3",
      };

      const warningHeader = `[AUDIT FLAGGED: SUSPECT CROSS-LEAD TEST DATA]\n*Warning: This note was identified as mismatched test data from pre-sprint-8.3 testing.*\n\n`;
      const updatedContent = existingAct.content?.startsWith("[AUDIT FLAGGED")
        ? existingAct.content
        : `${warningHeader}${existingAct.content || ""}`;

      await prisma.leadActivity.update({
        where: { id: item.activityId },
        data: {
          content: updatedContent,
          metadata: updatedMetadata,
        },
      });

      console.log(`[FLAGGED] Activity ${item.activityId} successfully marked with audit metadata.`);
    }
    console.log("\nRemediation complete. All suspect historical records preserved with full audit trail.");
  } else if (!isApply && flaggedRecords.length > 0) {
    console.log("\nDRY RUN complete. Run with --apply to flag these records non-destructively.");
  } else {
    console.log("\nNo contaminated records found. CRM dataset is clean.");
  }
}

remediateHistoricalNotes()
  .catch((err) => {
    console.error("Remediation execution failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
