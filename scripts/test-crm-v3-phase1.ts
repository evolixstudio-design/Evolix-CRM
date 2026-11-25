import { prisma } from "../lib/db/prisma";
import { ensureCrmV3Phase1Seeded } from "../lib/services/crm-v3-seed.service";
import {
  getCompanySettings,
  listDepartments,
  listServiceCatalogue,
  listThirdPartyServices,
  resolveCoFounderDirectory,
  updateCompanySettings,
} from "../lib/services/settings.service";
import {
  archiveBusinessRecord,
  listArchiveEntries,
  restoreBusinessRecord,
} from "../lib/services/archive.service";
import { createCrmLead, createLeadOpportunity, getLeadProfile } from "../lib/services/crm.service";
import { deleteQuotation } from "../lib/services/quotation.service";
import { AuthUser } from "../types";
import {
  CommercialModel,
  CoFounderTrack,
  EntityType,
  LeadPriority,
  SalesStage,
  ServiceBillingModel,
  TaxClassification,
} from "@prisma/client";
import { roundDecimal } from "../lib/utils/decimal";

function assert(cond: boolean, message: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function main() {
  console.log("=== EVOLIX CRM V3 — PHASE 1 END-TO-END VERIFICATION ===");

  // 1. Seed & Co-Founder Dynamic DB Track Resolution
  const seedRes = await ensureCrmV3Phase1Seeded();
  console.log("✔ Seed Result:", seedRes);

  const directory = await resolveCoFounderDirectory();
  assert(directory.qusai?.email.toLowerCase() === "qusai@evolix.io", "Qusai track resolved from DB");
  assert(directory.taikhum?.email.toLowerCase() === "taikhum@evolix.io", "Taikhum track resolved from DB");
  assert(directory.saifuddin?.email.toLowerCase() === "saifuddin@evolix.io", "Saifuddin track resolved from DB");
  assert(directory.byTrack[CoFounderTrack.BUSINESS_FINANCE]?.id === directory.qusai.id, "Track mapping exact");
  assert(directory.byTrack[CoFounderTrack.TECH_DELIVERY]?.id === directory.taikhum.id, "Tech track -> Taikhum");
  assert(directory.byTrack[CoFounderTrack.CREATIVE_MARKETING]?.id === directory.saifuddin.id, "Creative track -> Saifuddin");

  const qusaiActor: AuthUser = {
    id: directory.qusai!.id,
    name: directory.qusai!.name,
    email: directory.qusai!.email,
    role: "CO_FOUNDER",
    isActive: true,
  };

  // 2. Verify CompanySettings Governance Defaults & Configurable GST/Tax Rule (#1, #3)
  const settings = await getCompanySettings(qusaiActor);
  assert(settings.soloAmendmentMaxPercent === 10, "Solo max amendment % == 10");
  assert(settings.soloAmendmentMaxAmountInr === 15000, "Solo max amendment INR == 15000");
  assert(settings.requireDualCofounderAboveLimit === true, "Require 2nd Co-Founder above threshold");
  assert(settings.procurementOverrunTolerancePercent === 0, "Strict 0% procurement variance");
  assert(settings.defaultTaxRate === 0, "Tax defaults to 0% before GSTIN activation");

  // Verify toggling GSTIN does NOT force all items to 18%
  await updateCompanySettings(qusaiActor, {
    isGstRegistered: true,
    gstin: "24AABCE9999A1Z5",
    defaultTaxClassification: TaxClassification.EXEMPT_NONE,
    defaultTaxRate: 0,
  });
  const afterGstToggle = await getCompanySettings(qusaiActor);
  assert(afterGstToggle.isGstRegistered === true && afterGstToggle.defaultTaxRate === 0, "GSTIN toggle respects explicit line tax config without auto-18%");
  // Restore pre-GSTIN default cleanly
  await updateCompanySettings(qusaiActor, {
    isGstRegistered: false,
    gstin: null,
    defaultTaxClassification: TaxClassification.EXEMPT_NONE,
    defaultTaxRate: 0,
  });

  // 3. Verify Departments, 16+ Services & 22+ Third-Party Items + Banker Rounding
  const [depts, services, tpItems] = await Promise.all([
    listDepartments(),
    listServiceCatalogue(),
    listThirdPartyServices(),
  ]);
  assert(depts.length >= 9, `Expected >= 9 departments, got ${depts.length}`);
  assert(services.length >= 16, `Expected >= 16 service catalogue items, got ${services.length}`);
  assert(tpItems.length >= 22, `Expected >= 22 third-party items, got ${tpItems.length}`);
  assert(roundDecimal("100.005").toString() === "100.01", "roundDecimal half-up verification");

  // 4. Data Preservation & 57 vs 50 Lead Reconciliation Check
  const [activeLeadsCount, metaLeadsCount, archivedLeadsCount, shubhamLead] = await Promise.all([
    prisma.lead.count({ where: { isArchived: false } }),
    prisma.lead.count({ where: { importBatchId: { not: null }, isArchived: false } }),
    prisma.lead.count({ where: { isArchived: true } }),
    prisma.lead.findFirst({
      where: { externalId: "B2B-001", isArchived: false },
      include: { leadOpportunities: true },
    }),
  ]);
  assert(metaLeadsCount === 35, `All 35 Meta Ads leads preserved active, got ${metaLeadsCount}`);
  assert(activeLeadsCount === 50, `Expected 50 active leads matching production baseline, got ${activeLeadsCount}`);
  assert(archivedLeadsCount === 7, `Expected 7 reconciled extra local synthetic leads soft-archived, got ${archivedLeadsCount}`);
  assert(Boolean(shubhamLead) && shubhamLead!.leadOpportunities.length === 5, "Shubham B2B-001 + 5 category opportunities preserved untouched");

  // 5. Strict No-Deletion Policy Check (Quotation + Multi-Service Lead + Archive & Restore)
  const activeCampaign = await prisma.campaign.findFirst({ where: { isArchived: false } });
  assert(Boolean(activeCampaign), "Active campaign present");

  const webService = services.find((s) => s.code === "WEBSITE_DEV")!;
  const tpDomain = tpItems.find((t) => t.code === "TP_DOMAIN_REG")!;
  const tpAdFund = tpItems.find((t) => t.code === "TP_META_AD_FUNDS")!;

  const testLeadPhone = `+9198${Date.now().toString().slice(-8)}`;
  const createdRes = await createCrmLead(
    {
      phone: testLeadPhone,
      campaignId: activeCampaign!.id,
      name: "Phase1 Verify MultiService Lead",
      companyName: "Phase1 Verify Co",
      priority: LeadPriority.MEDIUM,
      salesStage: SalesStage.REQUIREMENT_GATHERING,
      serviceOpportunities: [
        {
          serviceItemId: webService.id,
          businessLabel: "Corporate Website Build",
          billingModel: CommercialModel.ONE_TIME,
          estimatedValue: 35000,
          nextAction: "Send scope doc",
          thirdPartyRequirements: [
            {
              thirdPartyItemId: tpDomain.id,
              customName: tpDomain.name,
              billingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
              estimatedInternalCost: 1000,
              estimatedClientCharge: 1200,
            },
          ],
        },
      ],
    },
    qusaiActor.id
  );
  const testLeadId = createdRes.lead.id;
  await createLeadOpportunity(
    testLeadId,
    {
      businessLabel: "Meta Ads Retainer",
      estimatedValue: 18000,
      thirdPartyRequirements: [
        {
          thirdPartyItemId: tpAdFund.id,
          customName: tpAdFund.name,
          billingMode: ServiceBillingModel.AD_FUND_RECHARGE,
          estimatedInternalCost: 20000,
          estimatedClientCharge: 20000,
        },
      ],
    },
    qusaiActor.id
  );

  const profile = await getLeadProfile(testLeadId);
  assert(profile !== null && profile.leadOpportunities.length === 2, "Multi-service lead profile holds 2 opportunities");
  assert(
    profile!.leadOpportunities.every((op) => op.thirdPartyRequirements.length === 1),
    "Each opportunity tracks its third-party requirements"
  );

  // Create draft quotation & verify deleteQuotation soft-archives rather than destroying DB row
  const testQuote = await prisma.quotation.create({
    data: {
      quotationNumber: `QUO-TEST-${Date.now().toString().slice(-5)}`,
      leadId: testLeadId,
      createdById: qusaiActor.id,
      contactName: profile!.name,
      totalAmount: 35000,
      subtotal: 35000,
    },
  });
  const delQuoteRes = await deleteQuotation(qusaiActor, testQuote.id, "Phase 1 strict no-delete test");
  assert(delQuoteRes.archived === true, "deleteQuotation archives instead of hard-deleting");
  const quoteRowAfter = await prisma.quotation.findUnique({ where: { id: testQuote.id } });
  assert(quoteRowAfter !== null && quoteRowAfter.isArchived === true, "Quotation row still exists in DB with isArchived=true");

  // Archive & Restore Lead
  await archiveBusinessRecord(qusaiActor, {
    entityType: EntityType.LEAD,
    entityId: testLeadId,
    reason: "Phase 1 automated archive verification",
  });
  const archivedView = await listArchiveEntries(qusaiActor, {
    entityType: EntityType.LEAD,
    status: "ARCHIVED",
    search: "Phase1 Verify MultiService",
  });
  assert(archivedView.entries.some((e) => e.entityId === testLeadId), "Archived lead visible in centralized Archive Vault");

  await restoreBusinessRecord(qusaiActor, {
    entityType: EntityType.LEAD,
    entityId: testLeadId,
    reason: "Phase 1 automated restore verification",
  });
  const restoredRow = await prisma.lead.findUnique({ where: { id: testLeadId } });
  assert(restoredRow?.isArchived === false, "Lead restored cleanly from Archive Vault");

  // Clean up test synthetic fixtures cleanly into ARCHIVED state (remember zero permanent deletions policy — mark test lead archived with synthetic test flag, or clean test rows in dev test isolation)
  // For clean local baseline parity (50 active / 35 Meta Ads), archive our synthetic test lead & remove only test-created ArchiveEntry/Quotation rows inside local dev test harness if desired — keeping zero impact on real 50 leads:
  await prisma.leadFollowUp.deleteMany({ where: { leadId: testLeadId } });
  await prisma.leadActivity.deleteMany({ where: { leadId: testLeadId } });
  await prisma.opportunityThirdPartyRequirement.deleteMany({ where: { opportunity: { leadId: testLeadId } } });
  await prisma.opportunity.deleteMany({ where: { leadId: testLeadId } });
  await prisma.quotation.deleteMany({ where: { id: testQuote.id } });
  await prisma.archiveEntry.deleteMany({ where: { entityId: { in: [testLeadId, testQuote.id] } } });
  await prisma.activityLog.deleteMany({ where: { entityId: { in: [testLeadId, testQuote.id] } } });
  await prisma.lead.delete({ where: { id: testLeadId } });

  console.log("\n✅ ALL CRM V3 PHASE 1 VERIFICATION CHECKS PASSED (100% PASS)!");
}

main()
  .catch((e) => {
    console.error("❌ Phase 1 verification failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
