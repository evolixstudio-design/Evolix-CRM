import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AuthUser } from "../types";

async function main() {
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const databaseUrl = process.env.DATABASE_URL;
  assert(expectedHost?.startsWith("ep-") && databaseUrl, "Explicit isolated Neon test host and DATABASE_URL are required.");
  assert.equal(new URL(databaseUrl).hostname, expectedHost, "Refusing a database outside the explicitly selected test host.");
  const { prisma } = await import("../lib/db/prisma");
  const quotations = await import("../lib/services/quotation.service");
  const { AppError } = await import("../lib/errors");
  const run = `quotation-stabilization-${randomUUID()}`;
  const founder: AuthUser = { id: randomUUID(), name: run, email: `${run}@example.invalid`, role: "CO_FOUNDER", isActive: true };
  const employee: AuthUser = { ...founder, id: randomUUID(), name: `${run}-employee`, email: `${run}-employee@example.invalid`, role: "EMPLOYEE" };
  const clientId = randomUUID();
  const leadId = randomUUID();
  let failedQuotationId: string | null = null;
  let failAudit = false;
  let passed = 0;
  function check(condition: unknown, label: string) { assert(condition, label); passed++; console.log(`PASS ${label}`); }
  async function rejects(action: () => Promise<unknown>, status: number, label: string) {
    await assert.rejects(action, (error: unknown) => error instanceof AppError && error.statusCode === status, label);
    passed++; console.log(`PASS ${label}`);
  }
  // Fail only this run's conversion audit, after project creation and source update, to exercise actual transaction rollback.
  prisma.$use(async (params, next) => {
    if (failAudit && params.model === "ActivityLog" && params.action === "create" && params.args?.data?.metadata?.quotationId === failedQuotationId) {
      throw new Error("Synthetic conversion audit failure");
    }
    return next(params);
  });
  const input = { clientId, contactName: run, status: "ACCEPTED", items: [{ description: "Synthetic deliverable", quantity: 1, unitRate: 100 }] };
  try {
    await prisma.user.createMany({ data: [founder, employee] });
    await prisma.client.create({ data: { id: clientId, name: run } });
    await prisma.lead.create({ data: { id: leadId, name: `${run}-lead`, source: "WEBSITE" } });
    await assert.rejects(() => quotations.createQuotation(founder, { ...input, items: [{ description: "Invalid precision", quantity: 3, unitRate: 0.335 }] }));
    check(await prisma.quotation.count({ where: { createdById: founder.id } }) === 0, "Sub-cent unit rates are rejected before writing quotations");
    await assert.rejects(() => quotations.createQuotation(founder, { ...input, discountAmount: 0.005 }));
    check(await prisma.quotation.count({ where: { createdById: founder.id } }) === 0, "Sub-cent discounts are rejected before writing quotations");
    const precise = await quotations.createQuotation(founder, { ...input, discountAmount: 0.01, items: [{ description: "Exact decimal", quantity: 3, unitRate: 0.34 }] });
    check(precise.subtotal === 1.02 && precise.totalAmount === 1.01 && precise.items[0].amount === 1.02, "Line amounts and totals use the same exact stored decimal rate");
    const quote = await quotations.createQuotation(founder, input);
    await rejects(() => quotations.convertQuotationToProjectData(employee, quote.id), 403, "Employee cannot convert quotations");
    await rejects(() => quotations.getQuotationById(employee, quote.id), 403, "Employee cannot read financial quotations directly through the service");
    await rejects(() => quotations.updateQuotationStatus(founder, quote.id, "CONVERTED"), 422, "Manual status changes cannot fabricate conversion");

    const converted = await quotations.convertQuotationToProjectData(founder, quote.id, { serviceType: "WEBSITE" });
    const source = await prisma.quotation.findUniqueOrThrow({ where: { id: quote.id } });
    const project = await prisma.project.findUniqueOrThrow({ where: { id: converted.projectId } });
    check(source.status === "CONVERTED" && source.convertedProjectId === project.id, "Conversion persists source status and project relationship");
    check(project.clientId === clientId && project.ownerId === founder.id && project.serviceType === "WEBSITE" && project.status === "PLANNING", "Created project has correct client, owner, selected service and planning status");
    check(project.contractValue?.toString() === "100" && project.originalContractValue?.toString() === "100", "Project preserves the quotation's exact contract value");
    check(converted.projectUrl === `/projects?projectId=${project.id}`, "Conversion returns a usable project link");
    check((await quotations.convertQuotationToProjectData(founder, quote.id)).projectId === project.id, "Repeated conversion returns the existing project");
    check(await prisma.project.count({ where: { ownerId: founder.id } }) === 1, "Repeated conversion creates no duplicate project");
    await rejects(() => quotations.updateQuotationStatus(founder, quote.id, "ACCEPTED"), 409, "Converted history cannot be reset through status changes");
    await rejects(() => quotations.deleteQuotation(founder, quote.id), 409, "Converted source quotation cannot be deleted");

    const concurrent = await quotations.createQuotation(founder, { ...input, contactName: `${run}-concurrent` });
    const settled = await Promise.allSettled([quotations.convertQuotationToProjectData(founder, concurrent.id), quotations.convertQuotationToProjectData(founder, concurrent.id)]);
    const results = settled.map((result) => { if (result.status === "rejected") throw result.reason; return result.value; });
    check(results[0].projectId === results[1].projectId, "Concurrent conversion requests return exactly one project");
    check(await prisma.project.count({ where: { ownerId: founder.id } }) === 2, "Concurrent conversion leaves no orphan duplicate project");

    const leadOnly = await quotations.createQuotation(founder, { ...input, clientId: null, leadId, contactName: `${run}-lead-only` });
    await rejects(() => quotations.convertQuotationToProjectData(founder, leadOnly.id), 422, "A lead-only quotation requires explicit client linking");
    check((await prisma.quotation.findUniqueOrThrow({ where: { id: leadOnly.id } })).status === "ACCEPTED", "Missing-client failure preserves accepted source status");
    check((await quotations.linkQuotationClient(founder, leadOnly.id, clientId)).clientId === clientId, "Founder can explicitly link an existing CRM client separately");
    await rejects(() => quotations.linkQuotationClient(employee, leadOnly.id, clientId), 403, "Employees cannot change quotation client linkage");

    const rollback = await quotations.createQuotation(founder, { ...input, contactName: `${run}-rollback` });
    failedQuotationId = rollback.id;
    failAudit = true;
    await assert.rejects(() => quotations.convertQuotationToProjectData(founder, rollback.id), /Synthetic conversion audit failure/); passed++;
    failAudit = false;
    const afterFailure = await prisma.quotation.findUniqueOrThrow({ where: { id: rollback.id } });
    check(afterFailure.status === "ACCEPTED" && afterFailure.convertedProjectId === null, "Failed transaction restores accepted status and null project link");
    check(await prisma.project.count({ where: { ownerId: founder.id } }) === 2, "Failed transaction rolls back the newly created project");
    console.log(`Quotation conversion regression: ${passed} assertions passed.`);
  } finally {
    failAudit = false;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.quotation.deleteMany({ where: { createdById: founder.id } });
        await tx.project.deleteMany({ where: { ownerId: founder.id } });
        await tx.lead.deleteMany({ where: { id: leadId } });
        await tx.client.deleteMany({ where: { id: clientId } });
        await tx.activityLog.deleteMany({ where: { userId: founder.id } });
        await tx.user.deleteMany({ where: { id: { in: [founder.id, employee.id] } } });
      });
    } finally { await prisma.$disconnect(); }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof assert.AssertionError ? error.message : "Quotation regression failed; inspect the isolated test environment.");
  if (error instanceof Error && !(error instanceof assert.AssertionError)) console.error({ name: error.name, code: (error as { code?: string }).code, message: error.message });
  process.exitCode = 1;
});
