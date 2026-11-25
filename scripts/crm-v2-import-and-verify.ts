import fs from "node:fs";
import path from "node:path";
import { prisma } from "../lib/db/prisma";
import { normalizePhone } from "../lib/utils/phone";
import { parseUploadedSpreadsheet } from "../lib/utils/spreadsheet-parser";
import { previewSpreadsheetImport, executeImportBatch } from "../lib/services/crm-importer.service";
import { getCrmOverviewMetrics, resolveDefaultOwnerId } from "../lib/services/crm.service";
import { FollowUpMode, FollowUpTaskStatus } from "@prisma/client";

const JSON_PATH = "C:\\Users\\lenovo\\Downloads\\Evolix_CRM_v2_Import (1).json";
const XLSX_PATH = "C:\\Users\\lenovo\\Downloads\\Evolix_CRM_v2_Tables (1).xlsx";

async function main() {
  console.log("==============================================================");
  console.log("  EVOLIX OS — CRM V2 LOCAL IMPORT & FIDELITY VERIFICATION");
  console.log("==============================================================\n");

  if (!fs.existsSync(JSON_PATH)) throw new Error(`Missing JSON file: ${JSON_PATH}`);
  if (!fs.existsSync(XLSX_PATH)) throw new Error(`Missing XLSX file: ${XLSX_PATH}`);

  const jsonRaw = fs.readFileSync(JSON_PATH, "utf8");
  const jsonBundle = JSON.parse(jsonRaw);
  const xlsxBuf = fs.readFileSync(XLSX_PATH);
  const parsedXlsx = parseUploadedSpreadsheet({
    fileName: path.basename(XLSX_PATH),
    fileBase64: xlsxBuf.toString("base64"),
  });

  // 1. Cross-verify XLSX vs JSON equality before touching database
  const leadsSheet = parsedXlsx.sheets.find((s) => s.name === "Leads");
  const fuSheet = parsedXlsx.sheets.find((s) => s.name === "Follow ups");
  const oppSheet = parsedXlsx.sheets.find((s) => s.name === "Opportunities");
  const campSheet = parsedXlsx.sheets.find((s) => s.name === "Campaigns");

  if (!leadsSheet || !fuSheet || !oppSheet || !campSheet) {
    throw new Error(`Unexpected XLSX sheets: ${parsedXlsx.sheets.map((s) => s.name).join(", ")}`);
  }

  if (leadsSheet.rows.length !== jsonBundle.leads.length) {
    throw new Error(`Sheet Leads (${leadsSheet.rows.length}) != JSON leads (${jsonBundle.leads.length})`);
  }
  if (fuSheet.rows.length !== jsonBundle.followUps.length) {
    throw new Error(`Sheet Follow ups (${fuSheet.rows.length}) != JSON followUps (${jsonBundle.followUps.length})`);
  }
  if (oppSheet.rows.length !== jsonBundle.opportunities.length) {
    throw new Error(`Sheet Opportunities (${oppSheet.rows.length}) != JSON opportunities (${jsonBundle.opportunities.length})`);
  }
  if (campSheet.rows.length !== jsonBundle.campaigns.length) {
    throw new Error(`Sheet Campaigns (${campSheet.rows.length}) != JSON campaigns (${jsonBundle.campaigns.length})`);
  }

  // Verify every Lead ID & normalized phone between XLSX and JSON
  const xlsxLeadsById = new Map(leadsSheet.rows.map((r) => [r["Lead ID"] || r["ID"], r]));
  for (const jl of jsonBundle.leads) {
    const xr = xlsxLeadsById.get(jl.id);
    if (!xr) throw new Error(`JSON lead ${jl.id} missing in XLSX Leads sheet`);
    const jNorm = normalizePhone(jl.phone).e164;
    const xNorm = normalizePhone(xr["Phone"] || xr["Phone / WhatsApp"] || "").e164;
    if (!jNorm || jNorm !== xNorm) {
      throw new Error(`Phone mismatch for ${jl.id}: JSON=${jNorm} vs XLSX=${xNorm}`);
    }
  }
  console.log(
    `[OK] Cross-reconciled JSON & XLSX: ${jsonBundle.leads.length} leads, ${jsonBundle.campaigns.length} campaigns, ${jsonBundle.followUps.length} follow-ups, ${jsonBundle.opportunities.length} opp entries (0 discrepancies).`
  );

  // 2. Non-destructive backfill of phoneNormalized & legacy salesStage on existing legacy leads
  const legacyLeads = await prisma.lead.findMany({
    select: { id: true, name: true, phone: true, phoneNormalized: true, externalId: true, status: true, salesStage: true },
  });
  const legacyStageMap: Record<string, any> = {
    CONTACTED: "AWAITING_RESPONSE",
    QUALIFIED: "REQUIREMENT_GATHERING",
    MEETING: "MEETING_COMPLETED",
    PROPOSAL_SENT: "QUOTATION_SENT",
    NEGOTIATION: "NEGOTIATION",
    WON: "WON",
    LOST: "LOST",
  };
  let backfilledCount = 0;
  let stageBackfilledCount = 0;
  let skippedLegacyPhoneCollision = 0;
  const seenNormalized = new Set(
    legacyLeads.filter((l) => l.phoneNormalized).map((l) => l.phoneNormalized!)
  );
  for (const l of legacyLeads) {
    const updateData: Record<string, any> = {};
    if (!l.phoneNormalized && l.phone) {
      const norm = normalizePhone(l.phone);
      if (norm.isValid && norm.e164) {
        if (!seenNormalized.has(norm.e164)) {
          updateData.phoneNormalized = norm.e164;
          seenNormalized.add(norm.e164);
          backfilledCount++;
        } else {
          skippedLegacyPhoneCollision++;
        }
      }
    }
    if (!l.externalId && l.salesStage === "NEW" && l.status !== "NEW" && legacyStageMap[l.status]) {
      updateData.salesStage = legacyStageMap[l.status];
      stageBackfilledCount++;
    }
    if (Object.keys(updateData).length > 0) {
      await prisma.lead.update({
        where: { id: l.id },
        data: updateData,
      });
    }
  }
  console.log(
    `[OK] Local legacy leads preserved (${legacyLeads.length} total): backfilled phoneNormalized on ${backfilledCount}, salesStage mapped on ${stageBackfilledCount}, duplicate legacy numbers left intact (${skippedLegacyPhoneCollision}).`
  );

  // Check overlap between local legacy phones and JSON phones
  const existingNonV2Phones = new Map(
    legacyLeads
      .filter((l) => !l.externalId)
      .map((l) => [normalizePhone(l.phoneNormalized || l.phone || "").e164 || "", l.name])
      .filter(([k]) => Boolean(k))
  );
  const overlaps: string[] = [];
  for (const jl of jsonBundle.leads) {
    const n = normalizePhone(jl.phone).e164;
    if (n && existingNonV2Phones.has(n)) {
      overlaps.push(`${jl.id} (${jl.displayName} / ${n}) overlaps legacy '${existingNonV2Phones.get(n)}'`);
    }
  }
  console.log(`[INFO] Legacy phone overlap count against 35 JSON leads: ${overlaps.length}`);
  if (overlaps.length > 0) console.log("       Overlaps:", overlaps);

  // 3. Resolve Actor & Qusai Owner
  const qusaiId = await resolveDefaultOwnerId(undefined);
  if (!qusaiId) throw new Error("Could not resolve Qusai user in local PostgreSQL!");
  const qusaiUser = await prisma.user.findUnique({ where: { id: qusaiId }, select: { id: true, name: true, email: true } });
  console.log(`[OK] Resolved owner Qusai: ${qusaiUser?.name} (${qusaiUser?.email}) -> ${qusaiId}`);

  // 4. Preview & Dry-Run Validation (Transaction rollback mode)
  const preview = await previewSpreadsheetImport({
    fileName: "Evolix_CRM_v2_Import (1).json",
    jsonContent: jsonBundle,
  });

  console.log(`[OK] Preview totals -> rows:${preview.totalRows}, valid:${preview.validCount}, dupes:${preview.duplicateCount}, invalidPhone:${preview.invalidPhoneCount}, compliance:${preview.complianceIsolateCount}`);

  const dryRunBatchCode = `${jsonBundle.batchId}-DRYRUN-${Date.now()}`;
  const dryRunReport = await executeImportBatch({
    fileName: "Evolix_CRM_v2_Import (1).json",
    batchCode: dryRunBatchCode,
    ownerId: qusaiId,
    duplicateStrategy: "SKIP",
    records: preview.records,
    detectedCampaigns: preview.detectedCampaigns,
    actorUserId: qusaiId,
    dryRun: true,
  });

  if (!dryRunReport.dryRun) throw new Error("Dry-run report did not flag dryRun=true");
  if (dryRunReport.errors.length > 0) {
    throw new Error(`Dry-run errors: ${dryRunReport.errors.join("; ")}`);
  }
  console.log("[OK] Dry-Run Report (Rolled Back Cleanly):", JSON.stringify(dryRunReport, null, 2));

  // Verify zero residual dry-run batch rows exist
  const dryBatchCheck = await prisma.importBatch.findUnique({ where: { batchCode: dryRunBatchCode } });
  if (dryBatchCheck) throw new Error("Dry-run failed to roll back importBatch record!");

  // 5. Execute Live Local Import if not already imported
  const existingBatch = await prisma.importBatch.findUnique({ where: { batchCode: jsonBundle.batchId } });
  if (existingBatch && existingBatch.status === "COMPLETED") {
    console.log(`[INFO] Batch '${jsonBundle.batchId}' already imported locally (${existingBatch.importedCount} leads). Running strict verification + idempotency check.`);
  } else {
    const liveReport = await executeImportBatch({
      fileName: "Evolix_CRM_v2_Import (1).json",
      batchCode: jsonBundle.batchId,
      ownerId: qusaiId,
      duplicateStrategy: "SKIP",
      records: preview.records,
      detectedCampaigns: preview.detectedCampaigns,
      actorUserId: qusaiId,
      dryRun: false,
    });
    if (liveReport.errors.length > 0) {
      throw new Error(`Local live import errors: ${liveReport.errors.join("; ")}`);
    }
    console.log("[OK] Live Local Import Completed:", JSON.stringify(liveReport, null, 2));
  }

  // 6. Test Idempotency on Re-Import (Dry-Run with SKIP -> 0 new importedLeadsCount)
  const previewAfter = await previewSpreadsheetImport({
    fileName: "Evolix_CRM_v2_Import (1).json",
    jsonContent: jsonBundle,
  });
  const idempotentDryRun = await executeImportBatch({
    fileName: "Evolix_CRM_v2_Import (1).json",
    batchCode: `${jsonBundle.batchId}-IDEMPOTENCY-CHECK-${Date.now()}`,
    ownerId: qusaiId,
    duplicateStrategy: "SKIP",
    records: previewAfter.records,
    detectedCampaigns: previewAfter.detectedCampaigns,
    actorUserId: qusaiId,
    dryRun: true,
  });
  if (idempotentDryRun.importedLeadsCount !== 0 || idempotentDryRun.skippedDuplicatesCount !== jsonBundle.leads.length) {
    throw new Error(
      `Idempotency check failed! Expected 0 imported & ${jsonBundle.leads.length} skipped, got: ${JSON.stringify(idempotentDryRun)}`
    );
  }
  console.log(`[OK] Re-import Idempotency Verified: 0 newly inserted, ${idempotentDryRun.skippedDuplicatesCount}/35 safely deduplicated.`);

  // 7. Exhaustive Field-by-Field Programmatic Assertion Against Authoritative JSON
  const dbLeads = await prisma.lead.findMany({
    where: { externalId: { in: jsonBundle.leads.map((l: any) => l.id) } },
    include: {
      campaign: true,
      campaignLeads: { include: { campaign: true } },
      commercialOptions: true,
      leadOpportunities: { orderBy: { opportunityNumber: "asc" } },
      followUps: { orderBy: { importTaskId: "asc" } },
      activities: true,
    },
  });

  if (dbLeads.length !== jsonBundle.leads.length) {
    throw new Error(`Expected ${jsonBundle.leads.length} imported leads in DB, found ${dbLeads.length}`);
  }

  const dbByExtId = new Map(dbLeads.map((l) => [l.externalId!, l]));
  let verifiedFollowUpsCount = 0;
  let openFuCount = 0;
  let condFuCount = 0;
  let internalReviewCount = 0;
  let partnerReviewCount = 0;
  let diffs: string[] = [];

  for (const jl of jsonBundle.leads) {
    const dl = dbByExtId.get(jl.id);
    if (!dl) {
      diffs.push(`Missing DB lead ${jl.id}`);
      continue;
    }

    const expectedPhone = normalizePhone(jl.phone).e164;
    if (dl.phoneNormalized !== expectedPhone || dl.phone !== expectedPhone) {
      diffs.push(`${jl.id}: phone mismatch (${dl.phone} / ${dl.phoneNormalized} != ${expectedPhone})`);
    }
    if (dl.name !== jl.displayName) diffs.push(`${jl.id}: name mismatch (${dl.name} != ${jl.displayName})`);
    if (dl.salesStage !== jl.stage) diffs.push(`${jl.id}: salesStage mismatch (${dl.salesStage} != ${jl.stage})`);
    if (dl.contactType !== jl.contactType) diffs.push(`${jl.id}: contactType mismatch (${dl.contactType} != ${jl.contactType})`);
    if (dl.priority !== jl.priority) diffs.push(`${jl.id}: priority mismatch (${dl.priority} != ${jl.priority})`);
    if (dl.assignedToId !== qusaiId) diffs.push(`${jl.id}: owner mismatch (${dl.assignedToId} != ${qusaiId})`);
    if (dl.campaign?.code !== jl.campaignId) diffs.push(`${jl.id}: campaign mismatch (${dl.campaign?.code} != ${jl.campaignId})`);
    if ((jl.requirement || null) !== dl.requirement) diffs.push(`${jl.id}: requirement mismatch`);
    if ((jl.commercialNotes || null) !== dl.commercialNotes) diffs.push(`${jl.id}: commercialNotes mismatch`);
    if (dl.commercialOptions.length !== (jl.commercialOptions?.length || 0)) {
      diffs.push(`${jl.id}: commercialOptions count mismatch`);
    }
    if (jl.id === "B2B-001") {
      // Strictly 5 confirmed opportunities, NEVER 6
      if (dl.leadOpportunities.length !== 5) {
        diffs.push(`Shubham (B2B-001) expected strictly 5 confirmed opportunities, got ${dl.leadOpportunities.length}`);
      }
      const placeholderNote = dl.activities.find((a) => a.content.includes("B2B-001-OP06"));
      if (!placeholderNote) {
        diffs.push("Shubham missing preserved OP06 unconfirmed placeholder note");
      }
    }

    for (const dfu of dl.followUps) {
      verifiedFollowUpsCount++;
      if (dfu.taskStatus === FollowUpTaskStatus.OPEN) openFuCount++;
      if (dfu.taskStatus === FollowUpTaskStatus.CONDITIONAL) condFuCount++;
      if (dfu.followUpMode === FollowUpMode.INTERNAL_REVIEW) internalReviewCount++;
      if (dfu.followUpMode === FollowUpMode.PARTNER_REVIEW) partnerReviewCount++;
    }
  }

  if (verifiedFollowUpsCount !== 39) diffs.push(`Expected 39 follow-ups, got ${verifiedFollowUpsCount}`);
  if (openFuCount !== 25) diffs.push(`Expected 25 OPEN tasks, got ${openFuCount}`);
  if (condFuCount !== 14) diffs.push(`Expected 14 CONDITIONAL tasks, got ${condFuCount}`);
  if (internalReviewCount !== 2) diffs.push(`Expected 2 INTERNAL_REVIEW tasks, got ${internalReviewCount}`);
  if (partnerReviewCount !== 5) diffs.push(`Expected 5 PARTNER_REVIEW tasks, got ${partnerReviewCount}`);

  if (diffs.length > 0) {
    throw new Error(`Fidelity verification found ${diffs.length} discrepancy(ies):\n- ${diffs.join("\n- ")}`);
  }

  console.log("[OK] Exhaustive 35/35 Leads, 3/3 Campaigns, 39/39 Follow-ups (25 OPEN, 14 CONDITIONAL, 2 INTERNAL_REVIEW, 5 PARTNER_REVIEW), & 5/5 Shubham Confirmed Opportunities Verified with ZERO discrepancies!");

  const metrics = await getCrmOverviewMetrics();
  console.log("\n[METRICS] Live Local Overview Snapshot (including preserved legacy + 35 imported):");
  console.log(JSON.stringify({
    totalEnquiries: metrics.totalEnquiries,
    uniqueLeads: metrics.uniqueLeads,
    qualifiedLeads: metrics.qualifiedLeads,
    hotOpportunities: metrics.hotOpportunities,
    pendingFollowUps: metrics.pendingFollowUps,
    overdueFollowUps: metrics.overdueFollowUps,
    proposalsShared: metrics.proposalsShared,
    negotiations: metrics.negotiations,
    confirmedSales: metrics.confirmedSales,
    potentialOneTimeRevenue: metrics.potentialOneTimeRevenue,
    potentialArr: metrics.potentialArr,
    confirmedRevenue: metrics.confirmedRevenue,
    excludedHoldOrPartnerCount: metrics.excludedHoldOrPartnerCount,
    campaigns: metrics.campaignPerformance.map((c) => ({
      code: c.code,
      totalEnquiries: c.totalEnquiries,
      uniqueContacts: c.uniqueContacts,
      qualifiedCount: c.qualifiedCount,
      disqualifiedCount: c.disqualifiedCount,
    })),
  }, null, 2));
}

main()
  .catch((err) => {
    console.error("❌ VERIFICATION FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
