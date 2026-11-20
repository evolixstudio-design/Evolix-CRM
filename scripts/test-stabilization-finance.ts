import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AuthUser } from "../types";

async function main() {
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const databaseUrl = process.env.DATABASE_URL;
  assert(expectedHost?.startsWith("ep-") && databaseUrl, "Explicit isolated Neon test host and DATABASE_URL are required.");
  assert.equal(new URL(databaseUrl).hostname, expectedHost, "Refusing a database outside the explicitly selected test host.");
  const { prisma } = await import("../lib/db/prisma");
  const invoices = await import("../lib/services/invoice.service");
  const finance = await import("../lib/services/finance.service");
  const { paymentCreateSchema } = await import("../lib/validation/finance");
  const { AppError } = await import("../lib/errors");
  const run = `finance-stabilization-${randomUUID()}`;
  const founder: AuthUser = { id: randomUUID(), name: run, email: `${run}@example.invalid`, role: "CO_FOUNDER", isActive: true };
  const employee: AuthUser = { ...founder, id: randomUUID(), name: `${run}-employee`, email: `${run}-employee@example.invalid`, role: "EMPLOYEE" };
  const clientIds = [randomUUID(), randomUUID()];
  const projectIds = [randomUUID(), randomUUID()];
  const phaseIds = [randomUUID(), randomUUID()];
  let passed = 0;
  function check(condition: unknown, label: string) { assert(condition, label); passed++; console.log(`PASS ${label}`); }
  async function rejects(action: () => Promise<unknown>, status: number, label: string) {
    await assert.rejects(action, (error: unknown) => error instanceof AppError && error.statusCode === status, label);
    passed++; console.log(`PASS ${label}`);
  }
  const invoiceInput = { clientId: clientIds[0], projectId: projectIds[0], status: "SENT", taxRate: 0, items: [{ description: run, quantity: 1, unitRate: 100 }] };
  const paymentInput = { clientId: clientIds[0], projectId: projectIds[0], amount: 25, paymentDate: "2026-11-20T00:00:00.000Z", method: "BANK_TRANSFER", status: "PAID" };
  try {
    await prisma.user.createMany({ data: [founder, employee] });
    await prisma.client.createMany({ data: clientIds.map((id) => ({ id, name: run })) });
    await prisma.project.createMany({ data: projectIds.map((id, index) => ({ id, clientId: clientIds[index], name: run, serviceType: "WEBSITE", ownerId: founder.id })) });
    await prisma.projectPhase.createMany({ data: phaseIds.map((id, index) => ({ id, projectId: projectIds[index], name: run, amount: 100 })) });

    await assert.rejects(() => invoices.createInvoice(founder, { ...invoiceInput, status: "PAID" })); passed++;
    await rejects(() => invoices.createInvoice(founder, { ...invoiceInput, clientId: clientIds[1] }), 422, "Invoice cannot link another client's project");
    await rejects(() => invoices.createInvoice(employee, invoiceInput), 403, "Employee cannot create financial records");
    const exact = await invoices.createInvoice(founder, { ...invoiceInput, taxRate: 18, items: [{ description: run, quantity: 3, unitRate: 0.1 }] });
    check(exact.subtotal === 0.3 && exact.totalAmount === 0.35, "Invoice currency uses exact decimal line and tax rounding");
    await rejects(() => invoices.createInvoice(founder, { ...invoiceInput, discountAmount: 101 }), 422, "Discount cannot exceed subtotal");

    const invoice = await invoices.createInvoice(founder, invoiceInput);
    await prisma.projectPhase.update({ where: { id: phaseIds[0] }, data: { invoiceId: invoice.id } });
    const linked = { ...paymentInput, invoiceId: invoice.id, phaseId: phaseIds[0] };
    check(paymentCreateSchema.parse(linked).invoiceId === invoice.id, "Payment validation preserves invoice linkage");
    check(paymentCreateSchema.parse(linked).phaseId === phaseIds[0], "Payment validation preserves milestone linkage");
    await rejects(() => finance.createPayment(founder, { ...linked, clientId: clientIds[1] }), 422, "Payment rejects cross-client invoice linkage");
    await rejects(() => finance.createPayment(founder, { ...linked, phaseId: phaseIds[1] }), 422, "Payment rejects another project's milestone");
    await rejects(() => finance.createPayment(employee, linked), 403, "Employee cannot record payments");
    await rejects(() => invoices.updateInvoiceStatus(founder, invoice.id, "PAID"), 422, "Invoice cannot be marked paid without reconciliation");

    const payment = await finance.createPayment(founder, linked);
    check(payment.invoiceId === invoice.id && payment.phaseId === phaseIds[0], "Payment response retains both associations");
    check((await invoices.getInvoiceById(founder, invoice.id)).status === "PARTIALLY_PAID", "Partial receipt updates invoice status");
    check((await prisma.projectPhase.findUniqueOrThrow({ where: { id: phaseIds[0] } })).paymentStatus === "PARTIAL", "Partial receipt updates milestone status");
    await finance.updatePayment(founder, payment.id, { amount: 100 });
    check((await invoices.getInvoiceById(founder, invoice.id)).status === "PAID", "Full receipt marks invoice paid");
    await rejects(() => invoices.updateInvoiceStatus(founder, invoice.id, "SENT"), 409, "Manual status changes cannot erase payment evidence");
    await rejects(() => invoices.deleteInvoice(founder, invoice.id), 409, "Invoices with payment history cannot be deleted");
    await finance.updatePayment(founder, payment.id, { status: "REFUNDED" });
    check((await invoices.getInvoiceById(founder, invoice.id)).status !== "PAID", "Refunded receipt reopens invoice balance");
    const phase = await prisma.projectPhase.findUniqueOrThrow({ where: { id: phaseIds[0] } });
    check(phase.paymentStatus === "UNPAID" && phase.paymentReceivedDate === null, "Refund clears milestone receipt status and date");
    await finance.updatePayment(founder, payment.id, { status: "PAID" });
    await finance.deletePayment(founder, payment.id);
    check((await invoices.getInvoiceById(founder, invoice.id)).status !== "PAID", "Payment deletion recomputes invoice balance");

    const fractional = await invoices.createInvoice(founder, { ...invoiceInput, items: [{ description: run, quantity: 3, unitRate: 0.1 }] });
    await Promise.all([0.1, 0.2].map((amount) => finance.createPayment(founder, { ...paymentInput, invoiceId: fractional.id, amount })));
    const receipts = await prisma.payment.aggregate({ where: { invoiceId: fractional.id }, _sum: { amount: true } });
    check(receipts._sum.amount?.toString() === "0.3" && (await invoices.getInvoiceById(founder, fractional.id)).status === "PAID", "Concurrent fractional receipts reconcile exactly without lost updates");

    const discrepancy = await invoices.createInvoice(founder, invoiceInput);
    await prisma.invoice.update({ where: { id: discrepancy.id }, data: { status: "PAID" } });
    check((await invoices.getInvoiceById(founder, discrepancy.id)).requiresReconciliation === true, "Existing status discrepancy is surfaced in invoice details");
    await rejects(() => finance.createPayment(founder, { ...paymentInput, invoiceId: discrepancy.id }), 409, "Existing unreconciled paid status blocks silent correction");
    check(await prisma.payment.count({ where: { invoiceId: discrepancy.id } }) === 0, "Rejected reconciliation leaves no payment behind");
    check((await prisma.invoice.findUniqueOrThrow({ where: { id: discrepancy.id } })).status === "PAID", "Existing discrepancy remains available for explicit review");
    const legacyReceivedDate = new Date("2026-11-01T10:00:00.000Z");
    await prisma.projectPhase.update({ where: { id: phaseIds[1] }, data: { paymentStatus: "PAID", paymentReceivedDate: legacyReceivedDate } });
    await rejects(() => finance.createPayment(founder, {
      ...paymentInput, clientId: clientIds[1], projectId: projectIds[1], phaseId: phaseIds[1], status: "PENDING",
    }), 409, "Pending payment cannot silently clear a legacy milestone discrepancy");
    const legacyPhase = await prisma.projectPhase.findUniqueOrThrow({ where: { id: phaseIds[1] } });
    check(legacyPhase.paymentStatus === "PAID" && legacyPhase.paymentReceivedDate?.getTime() === legacyReceivedDate.getTime(), "Legacy milestone status and received date remain preserved for review");
    check(await prisma.payment.count({ where: { phaseId: phaseIds[1] } }) === 0, "Rejected milestone reconciliation creates no payment");

    console.log(`Finance regression: ${passed} assertions passed.`);
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        const paymentLogs = await tx.activityLog.findMany({ where: { userId: founder.id, entityType: "PAYMENT" }, select: { entityId: true } });
        await tx.notification.deleteMany({ where: { entityType: "PAYMENT", entityId: { in: paymentLogs.flatMap((log) => log.entityId ? [log.entityId] : []) } } });
        await tx.payment.deleteMany({ where: { recordedById: founder.id } });
        await tx.projectPhase.deleteMany({ where: { id: { in: phaseIds } } });
        await tx.invoiceItem.deleteMany({ where: { invoice: { createdById: founder.id } } });
        await tx.invoice.deleteMany({ where: { createdById: founder.id } });
        await tx.project.deleteMany({ where: { id: { in: projectIds } } });
        await tx.client.deleteMany({ where: { id: { in: clientIds } } });
        await tx.notification.deleteMany({ where: { userId: { in: [founder.id, employee.id] } } });
        await tx.activityLog.deleteMany({ where: { userId: founder.id } });
        await tx.user.deleteMany({ where: { id: { in: [founder.id, employee.id] } } });
      });
    } finally { await prisma.$disconnect(); }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof assert.AssertionError ? error.message : "Finance regression failed; inspect the isolated test environment.");
  process.exitCode = 1;
});
