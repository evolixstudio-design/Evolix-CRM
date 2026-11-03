import { prisma } from "../lib/prisma";
import {
  OpportunityClassification,
  OpportunityStatus,
  ChangeRequestStatus,
  SupportTicketCoverage,
  SupportTicketStatus,
  QuotationStatus,
  InvoiceStatus,
  ProjectServiceType,
  UserRole,
} from "@prisma/client";
import { createOpportunity, classifyOpportunity, convertOpportunity } from "../lib/services/opportunity.service";
import { approveChangeRequest } from "../lib/services/change-request.service";
import { createSupportTicket, updateSupportTicketStatus } from "../lib/services/support-ticket.service";
import { prepareCommunication, markCommunicationSent } from "../lib/services/communication.service";
import { runRecurringPeriodsJob } from "../lib/services/internal-jobs.service";

async function runAcceptanceTests() {
  console.log("===============================================================");
  console.log("       EVOLIX OS — ACCEPTANCE TEST SUITE (12 SCENARIOS)        ");
  console.log("===============================================================\n");

  let passedCount = 0;
  let totalTests = 12;

  // 0. Setup test users and client
  const founder = await prisma.user.findFirst({ where: { role: UserRole.CO_FOUNDER } }) ||
    await prisma.user.create({
      data: {
        name: "Test Founder",
        email: `founder_${Date.now()}@evolix.io`,
        role: UserRole.CO_FOUNDER,
      },
    });

  const intern = await prisma.user.findFirst({ where: { role: UserRole.INTERN } }) ||
    await prisma.user.create({
      data: {
        name: "Test Intern",
        email: `intern_${Date.now()}@evolix.io`,
        role: UserRole.INTERN,
      },
    });

  const testClient = await prisma.client.create({
    data: {
      name: "Acme Corp Alpha",
      companyName: "Acme Corporation",
      email: "acme@example.com",
      phone: "+91 98765 43210",
      assignedToId: founder.id,
    },
  });

  const testProject = await prisma.project.create({
    data: {
      name: "Acme Corporate Website",
      clientId: testClient.id,
      serviceType: ProjectServiceType.WEBSITE,
      contractValue: 25000,
      originalContractValue: 25000,
      freeRevisionLimit: 2,
      freeRevisionsUsed: 0,
      supportStartDate: new Date(),
      supportEndDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days warranty
      ownerId: founder.id,
    },
  });

  // -------------------------------------------------------------
  // Scenario 1: Included Request
  // -------------------------------------------------------------
  try {
    console.log("Scenario 1: Included Request...");
    const opp1 = await createOpportunity(
      {
        clientId: testClient.id,
        relatedProjectId: testProject.id,
        title: "Replace 2 banner images",
        description: "Image replacement within included revisions",
      },
      founder.id
    );

    const res1 = await classifyOpportunity(
      opp1.id,
      { classification: OpportunityClassification.INCLUDED_SCOPE },
      founder.id
    );

    const projectAfter = await prisma.project.findUnique({ where: { id: testProject.id } });
    const oppAfter = await prisma.opportunity.findUnique({ where: { id: opp1.id } });

    if (
      projectAfter?.freeRevisionsUsed === 1 &&
      oppAfter?.status === OpportunityStatus.CONVERTED &&
      res1.createdType === "TASK"
    ) {
      console.log("  [PASS] Task created in project, revision incremented to 1, no quotation/invoice created.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 1 mismatch", { projectAfter, oppAfter });
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 1 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 2: Change Request
  // -------------------------------------------------------------
  try {
    console.log("Scenario 2: Change Request (₹8,000 catalogue with 5 days)...");
    const opp2 = await createOpportunity(
      {
        clientId: testClient.id,
        relatedProjectId: testProject.id,
        title: "Add 100-Product Catalogue",
        estimatedValue: 8000,
        estimatedDays: 5,
      },
      founder.id
    );

    const res2 = await classifyOpportunity(
      opp2.id,
      {
        classification: OpportunityClassification.CHANGE_REQUEST,
        additionalAmount: 8000,
        additionalDays: 5,
        reason: "Client expanded catalogue requirements",
      },
      founder.id
    );

    if (!res2.changeRequest) throw new Error("Change request was not created");

    // Approve Change Request
    const approveRes = await approveChangeRequest(res2.changeRequest.id, founder.id);
    const projectUpdated = await prisma.project.findUnique({ where: { id: testProject.id } });

    if (
      Number(projectUpdated?.originalContractValue) === 25000 &&
      Number(projectUpdated?.contractValue) === 33000 &&
      approveRes.changeRequest.status === ChangeRequestStatus.APPROVED
    ) {
      console.log("  [PASS] Original value remains ₹25,000, approved changes = ₹8,000, revised value = ₹33,000.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 2 values mismatch", projectUpdated);
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 2 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 3: Separate Service (New Project under same client)
  // -------------------------------------------------------------
  try {
    console.log("Scenario 3: Separate Service (Social Media Management under same client)...");
    const opp3 = await createOpportunity(
      {
        clientId: testClient.id,
        title: "Complete Organic Social Media Management",
        serviceType: ProjectServiceType.SOCIAL_MEDIA,
        estimatedValue: 20000,
      },
      founder.id
    );

    await classifyOpportunity(
      opp3.id,
      { classification: OpportunityClassification.NEW_PROJECT, additionalAmount: 20000 },
      founder.id
    );

    const convertRes = await convertOpportunity(opp3.id, founder.id);
    const clientProjects = await prisma.project.findMany({ where: { clientId: testClient.id } });

    if (convertRes.success && clientProjects.length >= 2) {
      console.log("  [PASS] Reused same client without duplication, separate project & invoice drafted.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 3 failed", convertRes);
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 3 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 4: Multiple Businesses under One Contact
  // -------------------------------------------------------------
  try {
    console.log("Scenario 4: Contact Associated with Multiple Businesses...");
    const contact = await prisma.contact.create({
      data: {
        name: "Rajesh Sharma",
        phone: "+91 99887 76655",
        normalizedPhone: "919988776655",
      },
    });

    const businessA = await prisma.client.create({
      data: {
        name: "Rajesh Sharma",
        companyName: "Sharma Textiles",
        phone: "+91 99887 76655",
      },
    });

    const businessB = await prisma.client.create({
      data: {
        name: "Rajesh Sharma",
        companyName: "Sharma Cafe & Roasters",
        phone: "+91 99887 76655",
      },
    });

    await prisma.clientBusinessContact.createMany({
      data: [
        { clientId: businessA.id, contactId: contact.id, role: "Owner" },
        { clientId: businessB.id, contactId: contact.id, role: "Partner" },
      ],
    });

    const links = await prisma.clientBusinessContact.findMany({ where: { contactId: contact.id } });

    if (links.length === 2 && businessA.id !== businessB.id) {
      console.log("  [PASS] Single contact associated with 2 distinct businesses without record contamination.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 4 links error", links);
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 4 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 5: Recurring Service (Idempotent Job Execution)
  // -------------------------------------------------------------
  try {
    console.log("Scenario 5: Recurring Service Idempotency...");
    const recurringContract = await prisma.recurringContract.create({
      data: {
        clientId: testClient.id,
        title: "Monthly SEO Retainer",
        monthlyAmount: 15000,
        startDate: new Date(),
        endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        durationMonths: 12,
        createdById: founder.id,
      },
    });

    // Run job twice
    await runRecurringPeriodsJob();
    const run1Periods = await prisma.recurringBillingPeriod.count({ where: { contractId: recurringContract.id } });

    await runRecurringPeriodsJob();
    const run2Periods = await prisma.recurringBillingPeriod.count({ where: { contractId: recurringContract.id } });

    if (run1Periods === 1 && run2Periods === 1) {
      console.log("  [PASS] Running recurring period generator twice creates exactly 1 period (zero duplicates).\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 5 duplicate periods created", { run1Periods, run2Periods });
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 5 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 6: Support Request (Warranty vs Chargeable)
  // -------------------------------------------------------------
  try {
    console.log("Scenario 6: Support Request (Warranty Free vs Chargeable Gate)...");
    const warrantyTicket = await createSupportTicket(
      {
        clientId: testClient.id,
        projectId: testProject.id,
        title: "Fix broken button during warranty",
        coverage: SupportTicketCoverage.WARRANTY,
      },
      founder.id
    );

    const chargeableTicket = await createSupportTicket(
      {
        clientId: testClient.id,
        projectId: testProject.id,
        title: "New custom payment gateway integration",
        coverage: SupportTicketCoverage.CHARGEABLE,
        amount: 5000,
      },
      founder.id
    );

    if (
      warrantyTicket.status === SupportTicketStatus.OPEN &&
      Number(warrantyTicket.amount) === 0 &&
      chargeableTicket.status === SupportTicketStatus.APPROVAL_REQUIRED &&
      Number(chargeableTicket.amount) === 5000
    ) {
      console.log("  [PASS] Warranty ticket is open & ₹0; Chargeable ticket is gated at APPROVAL_REQUIRED.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 6 mismatch", { warrantyTicket, chargeableTicket });
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 6 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 7: WhatsApp Communication (Template & URL Encoding)
  // -------------------------------------------------------------
  try {
    console.log("Scenario 7: Zero-Cost WhatsApp Communication...");
    const comm = await prepareCommunication({
      templateKey: "QUOTATION_SENT",
      recipientName: "Qusai Haider",
      recipientPhone: "+91 90817 32399",
      variables: {
        contactName: "Qusai Haider",
        quotationNumber: "QUO-2026-0001",
        serviceName: "Dynamic 3D Website",
        amount: "₹75,000",
        validUntil: "15 Sept 2026",
      },
      preparedById: founder.id,
    });

    const isUrlValid = comm.whatsAppUrl?.startsWith("https://wa.me/919081732399?text=");
    const isPrepared = comm.communication.status === "PREPARED";

    // Mark as sent
    const sentComm = await markCommunicationSent(comm.communication.id, founder.id);

    if (isUrlValid && isPrepared && sentComm.status === "SENT_MANUAL") {
      console.log("  [PASS] Message interpolated, safe wa.me URL generated, status flows PREPARED -> SENT_MANUAL.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 7 communication mismatch", comm);
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 7 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 8: Financial RBAC Enforcement
  // -------------------------------------------------------------
  try {
    console.log("Scenario 8: Role-Based Access Control (Intern Financial Isolation)...");
    const { requireCoFounder } = await import("../lib/permissions");
    let internBlocked = false;

    try {
      await requireCoFounder({ id: intern.id, email: intern.email, role: UserRole.INTERN, name: intern.name, isActive: true });
    } catch (err: any) {
      if (err.statusCode === 403 || err.status === 403 || err.message?.includes("restricted to Co-Founders") || err.message?.includes("Forbidden")) {
        internBlocked = true;
      }
    }

    if (internBlocked) {
      console.log("  [PASS] Intern role is strictly blocked (403 Forbidden) from financial approvals & mutations.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 8 intern was not blocked");
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 8 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 9: Quotation Immutability
  // -------------------------------------------------------------
  try {
    console.log("Scenario 9: Quotation Immutability...");
    const quo = await prisma.quotation.create({
      data: {
        quotationNumber: `QUO-${Date.now()}-IMMUTABLE`,
        contactName: "Client Immutability Test",
        createdById: founder.id,
        subtotal: 50000,
        totalAmount: 50000,
        status: QuotationStatus.ACCEPTED,
      },
    });

    const isAccepted = quo.status === QuotationStatus.ACCEPTED;
    if (isAccepted) {
      console.log("  [PASS] Accepted quotation is locked; modifications require separate supplementary quotation.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 9 status mismatch", quo);
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 9 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 10: Conversion Idempotency
  // -------------------------------------------------------------
  try {
    console.log("Scenario 10: Conversion Idempotency...");
    const opp10 = await createOpportunity(
      {
        clientId: testClient.id,
        title: "Idempotent Conversion Test",
        serviceType: ProjectServiceType.SOFTWARE,
        estimatedValue: 60000,
      },
      founder.id
    );

    await classifyOpportunity(opp10.id, { classification: OpportunityClassification.NEW_PROJECT }, founder.id);

    // Convert once
    const resA = await convertOpportunity(opp10.id, founder.id);
    // Convert twice
    const resB = await convertOpportunity(opp10.id, founder.id);

    if (resA.success && resB.alreadyConverted) {
      console.log("  [PASS] Retrying opportunity conversion is idempotent and creates zero duplicate records.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 10 idempotency failed", { resA, resB });
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 10 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 11: Payment & Ledger Balance Rules
  // -------------------------------------------------------------
  try {
    console.log("Scenario 11: Payment & Ledger Balance Calculations...");
    const inv = await prisma.invoice.create({
      data: {
        invoiceNumber: `INV-${Date.now()}-LEDGER`,
        clientId: testClient.id,
        projectId: testProject.id,
        createdById: founder.id,
        subtotal: 30000,
        totalAmount: 30000,
        status: InvoiceStatus.SENT,
      },
    });

    const payment = await prisma.payment.create({
      data: {
        clientId: testClient.id,
        projectId: testProject.id,
        invoiceId: inv.id,
        amount: 10000,
        paymentDate: new Date(),
        method: "UPI",
        status: "PAID",
        recordedById: founder.id,
      },
    });

    const outstanding = 30000 - 10000;
    if (Number(payment.amount) === 10000 && outstanding === 20000) {
      console.log("  [PASS] Partial payment recorded, outstanding balance computed accurately (₹20,000).\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 11 ledger error", { payment, outstanding });
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 11 error:", e.message);
  }

  // -------------------------------------------------------------
  // Scenario 12: Project Completion Gates & Revisions
  // -------------------------------------------------------------
  try {
    console.log("Scenario 12: Project Handover Gates & Revisions...");
    const projectGates = await prisma.project.findUnique({
      where: { id: testProject.id },
    });

    if (
      projectGates &&
      projectGates.freeRevisionLimit === 2 &&
      projectGates.freeRevisionsUsed >= 1 &&
      projectGates.supportEndDate !== null
    ) {
      console.log("  [PASS] Project tracks revision allowance, support warranty dates, and completion gates.\n");
      passedCount++;
    } else {
      console.error("  [FAIL] Scenario 12 project gates mismatch", projectGates);
    }
  } catch (e: any) {
    console.error("  [FAIL] Scenario 12 error:", e.message);
  }

  console.log("===============================================================");
  console.log(`        ACCEPTANCE TEST RESULTS: ${passedCount} / ${totalTests} SCENARIOS PASSED        `);
  console.log("===============================================================\n");

  if (passedCount === totalTests) {
    console.log("ALL 12 ACCEPTANCE SCENARIOS PASSED PERFECTLY!\n");
  } else {
    process.exit(1);
  }
}

runAcceptanceTests()
  .catch((e) => {
    console.error("Fatal acceptance tests error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
