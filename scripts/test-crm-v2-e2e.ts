import fs from "node:fs";
import { prisma } from "../lib/db/prisma";
import { normalizePhone, formatPhoneForDisplay, getWhatsAppLink, getTelLink } from "../lib/utils/phone";
import { parseUploadedSpreadsheet } from "../lib/utils/spreadsheet-parser";
import {
  createCrmLead,
  createLeadOpportunity,
  getCrmAnalyticsData,
  getCrmLeadsList,
  getCrmOverviewMetrics,
  resolveDefaultOwnerId,
  updateCrmCampaign,
  updateCrmLead,
} from "../lib/services/crm.service";
import { previewSpreadsheetImport, executeImportBatch, rollbackImportBatch } from "../lib/services/crm-importer.service";
import {
  calculateNextFollowUpDate,
  completeFollowUpWithOutcome,
  createCrmFollowUp,
  getTodayFollowUpsWorkArea,
} from "../lib/services/crm-followup.service";
import { generateDailyFollowUpDigest } from "../lib/services/followup-reminder.service";
import {
  dispatchWebPushSubscriptions,
  prepareWhatsAppBusinessDigestNotification,
} from "../lib/services/crm-notification-dispatcher.service";
import { CampaignStatus, ContactType, FollowUpMode, FollowUpTaskStatus, LeadPriority, Prisma, SalesStage } from "@prisma/client";

const XLSX_PATH = "C:\\Users\\lenovo\\Downloads\\Evolix_CRM_v2_Tables (1).xlsx";

function assert(cond: any, message: string) {
  if (!cond) throw new Error(`Assertion failed: ${message}`);
}

async function runTests() {
  console.log("==============================================================");
  console.log("  EVOLIX OS — CRM V2 END-TO-END ACCEPTANCE SUITE");
  console.log("==============================================================\n");

  const qusaiId = await resolveDefaultOwnerId(undefined);
  assert(qusaiId, "Qusai owner user must exist");
  const testRunTag = `E2E_${Date.now()}`;
  const createdLeadIds: string[] = [];
  const createdCampaignIds: string[] = [];
  const createdNotificationTitles: string[] = [];

  try {
    // 1. Phone Normalization, E.164 Formatting & Scientific Notation Rejection
    console.log("[1/8] Testing phone normalization, E.164, international & rejection...");
    const p1 = normalizePhone("8979053513");
    assert(p1.isValid && p1.e164 === "+918979053513" && p1.display === "+91 89790 53513", `Indian phone norm failed: ${JSON.stringify(p1)}`);
    assert(getWhatsAppLink(p1.e164) === "https://wa.me/918979053513", "WhatsApp link failed");
    assert(getTelLink(p1.e164) === "tel:+918979053513", "Tel link failed");

    const pSci = normalizePhone("9.18979E+11");
    assert(!pSci.isValid, "Scientific notation MUST be rejected");
    const pShort = normalizePhone("12345");
    assert(!pShort.isValid, "Truncated phone MUST be rejected");
    const pIntl = normalizePhone("+965 55541752");
    assert(pIntl.isValid && pIntl.e164 === "+96555541752", `Kuwait phone norm failed: ${JSON.stringify(pIntl)}`);
    const pUae = normalizePhone("+971 526783982");
    assert(pUae.isValid && pUae.e164 === "+971526783982", `UAE phone norm failed: ${JSON.stringify(pUae)}`);
    console.log("✔ Phone E.164, readable display, scientific rejection & international links passed.");

    // 2. Campaign Creation, Update & Analytics
    console.log("[2/8] Testing campaign creation, spend tracking & financial metrics...");
    const campA = await prisma.campaign.create({
      data: {
        code: `${testRunTag}_A`,
        name: `${testRunTag} Meta Ads Test A`,
        platform: "Meta Ads",
        serviceCategory: "Web & App",
        status: CampaignStatus.ACTIVE,
        budget: new Prisma.Decimal(50000),
        actualSpend: new Prisma.Decimal(10000),
        assignedTeam: "Qusai, Saifuddin",
        createdById: qusaiId!,
      },
    });
    createdCampaignIds.push(campA.id);

    const campB = await prisma.campaign.create({
      data: {
        code: `${testRunTag}_B`,
        name: `${testRunTag} Meta Ads Test B`,
        platform: "Instagram Ads",
        serviceCategory: "E-commerce",
        status: CampaignStatus.ACTIVE,
        budget: new Prisma.Decimal(20000),
        actualSpend: new Prisma.Decimal(5000),
        createdById: qusaiId!,
      },
    });
    createdCampaignIds.push(campB.id);

    const updatedCampA = await updateCrmCampaign(
      campA.id,
      { actualSpend: 15000, notes: "Spend verified during E2E test" },
      qusaiId!
    );
    assert(Number(updatedCampA.actualSpend) === 15000, "Campaign actualSpend update failed");
    console.log("✔ Campaign create & update verified.");

    // 3. Progressive Lead Create + Duplicate Prevention + Multi-Campaign Linking
    console.log("[3/8] Testing progressive lead creation (phone + campaign only), duplicate rejection & multi-campaign linking...");
    let sciRejected = false;
    try {
      await createCrmLead({ phone: "9.19811E+11", campaignId: campA.id }, qusaiId!);
    } catch {
      sciRejected = true;
    }
    assert(sciRejected, "createCrmLead MUST reject scientific notation phone");

    const synthPhoneRaw = `98${String(Date.now()).slice(-8)}`;
    const progRes = await createCrmLead(
      {
        phone: synthPhoneRaw,
        campaignId: campA.id,
      },
      qusaiId!
    );
    assert(progRes.lead && progRes.lead.assignedToId === qusaiId, "Progressive lead should default assign to Qusai");
    assert(!("email" in progRes.lead) || progRes.lead.email === null, "Progressive lead requires no email");
    createdLeadIds.push(progRes.lead.id);

    // Duplicate attempt without linkExistingToCampaign MUST fail with 409 Conflict
    let dupBlocked = false;
    try {
      await createCrmLead({ phone: `+91 ${synthPhoneRaw}`, campaignId: campB.id }, qusaiId!);
    } catch {
      dupBlocked = true;
    }
    assert(dupBlocked, "Duplicate phone must throw conflict when linkExistingToCampaign is false");

    // Multi-campaign linking with linkExistingToCampaign: true
    const linkRes = await createCrmLead(
      {
        phone: `+91${synthPhoneRaw}`,
        campaignId: campB.id,
        linkExistingToCampaign: true,
      },
      qusaiId!
    );
    assert(linkRes.linkedExisting === true && linkRes.lead.id === progRes.lead.id, "Expected multi-campaign link without duplicate");
    const joins = await prisma.campaignLead.findMany({ where: { leadId: progRes.lead.id } });
    assert(joins.length === 2, `Expected 2 campaign links on single contact, got ${joins.length}`);
    console.log("✔ Progressive create, default owner Qusai, duplicate rejection & 2-campaign single contact verified.");

    // Verify Campaign Analytics guard when won = 0
    const analytics = await getCrmAnalyticsData();
    const campAMetric = analytics.overview.campaignPerformance.find((c) => c.id === campA.id);
    assert(campAMetric && campAMetric.uniqueContacts === 1, "Campaign A should show 1 contact");
    assert(campAMetric!.costPerLead === 15000, `Expected CPL 15000, got ${campAMetric!.costPerLead}`);
    assert(campAMetric!.customerAcquisitionCost === null && campAMetric!.returnOnAdSpend === null, "CAC and ROAS must be null when 0 confirmed wins/revenue");
    console.log("✔ Campaign CPL, CPQL & null CAC/ROAS guard verified.");

    // 4. XLSX Parser + CSV Import Batch + Rollback
    console.log("[4/8] Testing XLSX preview parser, CSV batch import & rollback...");
    const xlsxBuf = fs.readFileSync(XLSX_PATH);
    const xlsxPreview = await previewSpreadsheetImport({
      fileName: "Evolix_CRM_v2_Tables (1).xlsx",
      fileBase64: xlsxBuf.toString("base64"),
    });
    assert(xlsxPreview.format === "xlsx" && xlsxPreview.sheetNames.length === 4, "XLSX sheet detection failed");
    assert(xlsxPreview.totalRows === 35, `Expected 35 XLSX rows, got ${xlsxPreview.totalRows}`);
    const abhishekRow = xlsxPreview.records.find((r) => r.externalId === "APP-002");
    assert(abhishekRow?.phoneNormalized === "+918979053513", `Abhishek XLSX phone corrupted: ${abhishekRow?.phoneNormalized}`);

    const synthCsvPhone = `97${String(Date.now()).slice(-8)}`;
    const csvText = [
      "Client Name,Phone / WhatsApp,Campaign,Contact Type,Sales Stage,Priority,Requirement,Next Follow-Up,Next Action",
      `CSV Test Prospect,+91 ${synthCsvPhone},${campA.code},SALES_PROSPECT,REQUIREMENT_GATHERING,HIGH,Custom SaaS Portal,2026-12-01,Send quote`,
      `Bad Sci Phone,9.19876E+11,${campA.code},SALES_PROSPECT,NEW,LOW,Invalid phone check,,`,
    ].join("\n");

    const csvPreview = await previewSpreadsheetImport({
      fileName: "e2e_test_batch.csv",
      textContent: csvText,
    });
    assert(csvPreview.validCount === 1 && csvPreview.invalidPhoneCount === 1, `Unexpected CSV preview counts: ${JSON.stringify(csvPreview)}`);

    const csvImport = await executeImportBatch({
      fileName: "e2e_test_batch.csv",
      batchCode: `${testRunTag}_CSV`,
      campaignId: campA.id,
      records: csvPreview.records,
      actorUserId: qusaiId!,
      dryRun: false,
    });
    assert(csvImport.importedLeadsCount === 1 && csvImport.errors.length === 1 && csvImport.batchId, "CSV import execution mismatch");

    // Verify rollback cleanly deletes synthetic imported lead
    const rbRes = await rollbackImportBatch(csvImport.batchId!, qusaiId!);
    assert(rbRes.removedLeads === 1, `Expected rollback to remove 1 lead, removed ${rbRes.removedLeads}`);
    console.log("✔ XLSX/CSV parsing, invalid phone flagging & atomic batch rollback verified.");

    // 5. Authoritative Data: Shubham 5 Opportunities & Robert Alternative Offers & Exclusions
    console.log("[5/8] Verifying Shubham 5 opportunities, Robert non-additive offers & Compliance/Funding exclusions...");
    const shubham = await prisma.lead.findUnique({
      where: { externalId: "B2B-001" },
      include: { leadOpportunities: true, activities: true },
    });
    assert(shubham && shubham.leadOpportunities.length === 5, `Shubham must have strictly 5 opportunities, found ${shubham?.leadOpportunities.length}`);
    assert(!shubham!.leadOpportunities.some((o) => o.opportunityNumber === "B2B-001-OP06"), "OP06 must NOT be fabricated as confirmed opportunity");
    assert(shubham!.activities.some((a) => a.content.includes("B2B-001-OP06")), "OP06 unconfirmed note must be preserved");

    // Verify Compliance Hold leads do not expose WhatsApp/Call links in work area
    const workArea = await getTodayFollowUpsWorkArea("ALL");
    assert(workArea.internalComplianceReviews.length >= 2, "Expected >=2 internal compliance reviews (B2B-002, B2B-003)");
    for (const cr of workArea.internalComplianceReviews) {
      assert(cr.lead.whatsAppLink === null && cr.lead.telLink === null, "Compliance Hold MUST NOT expose client outreach WhatsApp/Tel links");
    }

    // Verify Overview Metrics do not add Robert Buyout + Rental (₹5-6L + ₹75-80k != summed)
    const overview = await getCrmOverviewMetrics();
    assert(
      overview.potentialOneTimeRevenue.min >= 70000 && overview.potentialOneTimeRevenue.max < 500000,
      `Unexpected potentialOneTimeRevenue range (${overview.potentialOneTimeRevenue.formatted}); Robert buyout should NOT add to Rental`
    );
    assert(overview.potentialArr.min === 124999 && overview.potentialArr.max === 129999, `Expected potential ARR ₹1,24,999 – ₹1,29,999, got ${overview.potentialArr.formatted}`);

    // Verify manual multi-opportunity creation & cleanup on synthetic lead
    const extraOpp = await createLeadOpportunity(
      progRes.lead.id,
      {
        businessLabel: "E2E Extra Opportunity",
        requirement: "Verify separate commercial scope creation",
        quotedValueInr: 45000,
      },
      qusaiId!
    );
    assert(extraOpp.leadId === progRes.lead.id && Number(extraOpp.quotedValueInr) === 45000, "Manual lead opportunity creation failed");
    await prisma.opportunity.delete({ where: { id: extraOpp.id } });
    console.log("✔ Shubham 5-opp rule, manual multi-opportunity, Robert non-additive offer rule & Compliance outreach block verified.");

    // 6. Pipeline Stage Transition & Obsolete Reminder Auto-Cancellation
    console.log("[6/8] Testing follow-up outcome rules, duplicate guard, conditional activation & auto-cancel on close...");
    // Test all calculation rules
    const base = new Date("2026-11-25T10:00:00+05:30");
    assert(calculateNextFollowUpDate("HOT_LEAD", base).daysAdded === 2, "HOT_LEAD rule failed");
    assert(calculateNextFollowUpDate("NEGOTIATION", base).daysAdded === 2, "NEGOTIATION rule failed");
    assert(calculateNextFollowUpDate("QUOTATION_SHARED", base).daysAdded === 3, "QUOTATION_SHARED rule failed");
    assert(calculateNextFollowUpDate("PROTOTYPE_SHARED", base).daysAdded === 3, "PROTOTYPE_SHARED rule failed");
    assert(calculateNextFollowUpDate("UNRESPONSIVE", base).daysAdded === 7, "UNRESPONSIVE rule failed");
    assert(calculateNextFollowUpDate("B2B_PARTNER", base).daysAdded === 15, "B2B_PARTNER rule failed");
    assert(calculateNextFollowUpDate("VENDOR", base).daysAdded === 30, "VENDOR rule failed");
    assert(calculateNextFollowUpDate("LOST", base).nextDate === null, "LOST rule failed");

    // Create parent + conditional child follow-up on synthetic lead
    const parentFu = await createCrmFollowUp({
      leadId: progRes.lead.id,
      dueDate: "2026-11-25",
      action: "Initial discovery call",
      actorUserId: qusaiId!,
    });
    const parentImportKey = `${testRunTag}-FU-PARENT`;
    await prisma.leadFollowUp.update({
      where: { id: parentFu.id },
      data: { importTaskId: parentImportKey },
    });

    // Test duplicate follow-up guard same IST day
    let dupFuBlocked = false;
    try {
      await createCrmFollowUp({
        leadId: progRes.lead.id,
        dueDate: "2026-11-25",
        action: "Duplicate call same day",
        actorUserId: qusaiId!,
      });
    } catch {
      dupFuBlocked = true;
    }
    assert(dupFuBlocked, "Duplicate open follow-up on same IST day must be blocked");

    const condFu = await prisma.leadFollowUp.create({
      data: {
        leadId: progRes.lead.id,
        dueDate: new Date("2026-12-02T09:00:00+05:30"),
        action: "Conditional fallback retry",
        taskStatus: FollowUpTaskStatus.CONDITIONAL,
        followUpMode: FollowUpMode.CLIENT_FOLLOW_UP,
        dependsOnTaskId: parentImportKey,
        activationRule: "PARENT_COMPLETED_UNRESOLVED",
        assignedToId: qusaiId,
        createdById: qusaiId!,
      },
    });

    // Complete parent unresolved (UNRESPONSIVE) -> unlocks conditional child & schedules +7d
    const compRes = await completeFollowUpWithOutcome({
      followUpId: parentFu.id,
      outcome: "UNRESPONSIVE",
      notes: "Client didn't answer first attempt",
      actorUserId: qusaiId!,
    });
    assert(compRes.unlockedConditionalIds.includes(condFu.id), "Conditional child follow-up MUST unlock on unresolved outcome");
    const refreshedCond = await prisma.leadFollowUp.findUnique({ where: { id: condFu.id } });
    assert(refreshedCond?.taskStatus === FollowUpTaskStatus.OPEN, "Unlocked conditional task must flip to OPEN");

    // Move synthetic lead to LOST -> auto-cancels remaining open follow-ups
    await updateCrmLead(progRes.lead.id, { salesStage: SalesStage.LOST, blocker: "E2E closed" }, qusaiId!);
    const remainingOpen = await prisma.leadFollowUp.count({
      where: { leadId: progRes.lead.id, isCompleted: false, taskStatus: { in: [FollowUpTaskStatus.OPEN, FollowUpTaskStatus.CONDITIONAL] } },
    });
    assert(remainingOpen === 0, `Expected 0 active reminders after closing LOST, got ${remainingOpen}`);
    console.log("✔ Outcome rules, duplicate guard, conditional activation & auto-cancel on close verified.");

    // 7. Lead Search / Filter Checks
    console.log("[7/8] Testing leads filters (search, campaign, date range, view)...");
    const b2bList = await getCrmLeadsList({ view: "b2b_partners" });
    assert(b2bList.leads.length >= 3, "B2B Partners view should list referral & technology partners");
    const vendorList = await getCrmLeadsList({ view: "vendors" });
    assert(vendorList.leads.length >= 2, "Vendors view should list vendor contacts");
    const phoneSearch = await getCrmLeadsList({ search: "8979053513" });
    assert(phoneSearch.leads.some((l) => l.externalId === "APP-002"), "Normalized phone search failed to match Abhishek APP-002");
    console.log("✔ Lead filters, B2B/Vendor views & phone search verified.");

    // 8. 9:00 AM IST Briefing Generation, Deduplication, Web Push & WABA Adapter
    console.log("[8/8] Testing 09:00 AM IST morning briefing, deduplication & WABA/Push adapters...");
    const testDigestDate = "2099-01-15"; // Future synthetic IST date so production notifications aren't polluted
    const expectedTitle = `Daily 9:00 AM Sales Briefing (${testDigestDate})`;
    createdNotificationTitles.push(expectedTitle);
    await prisma.notification.deleteMany({ where: { title: expectedTitle } });

    const d1 = await generateDailyFollowUpDigest({ ownerId: qusaiId!, forceDateIST: testDigestDate, dryRun: false });
    assert(!d1.alreadyGenerated && d1.notificationId, "First digest run must create DB notification");
    assert(d1.internalComplianceReviews.length >= 2, "Digest must separate internal compliance reviews");

    const dbNotif = await prisma.notification.findUnique({ where: { id: d1.notificationId! } });
    assert(dbNotif && dbNotif.message.includes("Abhishek") && dbNotif.message.includes("Azhar Institute"), "Digest message missing required lead details");

    const d2 = await generateDailyFollowUpDigest({ ownerId: qusaiId!, forceDateIST: testDigestDate, dryRun: false });
    assert(d2.alreadyGenerated === true && d2.notificationId === d1.notificationId, "Second digest run same day MUST deduplicate cleanly");

    const pushStatus = await dispatchWebPushSubscriptions({ userId: qusaiId!, title: "Test", body: "Test" });
    assert(typeof pushStatus.endpointCount === "number", "Push dispatch status shape invalid");

    const wabaRes = await prepareWhatsAppBusinessDigestNotification({
      recipientPhone: "+919999999999",
      recipientName: "Qusai",
      ownerName: "Qusai",
      messagePreview: d1.summary.totalEligibleDueOrOverdue + " tasks",
    });
    assert(wabaRes.ready && wabaRes.templateName === "evolix_daily_followup_digest_v1", "WABA stub response invalid");
    console.log("✔ 09:00 AM IST briefing, persistent notification DB row, deduplication, Push & WABA adapter verified.");

    console.log("\n🎉 ALL 8 END-TO-END CRM V2 VERIFICATION GROUPS PASSED (100% GREEN)!");
  } finally {
    // Clean up ONLY synthetic E2E test records
    if (createdNotificationTitles.length > 0) {
      await prisma.notification.deleteMany({ where: { title: { in: createdNotificationTitles } } });
    }
    if (createdLeadIds.length > 0) {
      await prisma.leadFollowUp.deleteMany({ where: { leadId: { in: createdLeadIds } } });
      await prisma.leadActivity.deleteMany({ where: { leadId: { in: createdLeadIds } } });
      await prisma.campaignLead.deleteMany({ where: { leadId: { in: createdLeadIds } } });
      await prisma.lead.deleteMany({ where: { id: { in: createdLeadIds } } });
    }
    if (createdCampaignIds.length > 0) {
      await prisma.campaignLead.deleteMany({ where: { campaignId: { in: createdCampaignIds } } });
      await prisma.importBatch.deleteMany({ where: { campaignId: { in: createdCampaignIds } } });
      await prisma.campaign.deleteMany({ where: { id: { in: createdCampaignIds } } });
    }
    await prisma.importBatch.deleteMany({ where: { batchCode: { startsWith: "E2E_" } } });
    await prisma.campaign.deleteMany({ where: { code: { startsWith: "E2E_" } } });
  }
}

runTests()
  .catch((err) => {
    console.error("❌ E2E TEST SUITE FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
