import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

async function main() {
  const url = process.env.DATABASE_URL;
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  if (!url || !expectedHost || new URL(url).hostname !== expectedHost) {
    throw new Error("Refusing payroll tests: explicit isolated EVOLIX_TEST_DATABASE_HOST must match DATABASE_URL.");
  }
  const { prisma } = await import("../lib/db/prisma");
  const payroll = await import("../lib/services/payroll.service");
  const prefix = "stabilization-payroll-";
  if (await prisma.user.count({ where: { NOT: { email: { startsWith: prefix } } } })) {
    await prisma.$disconnect();
    throw new Error("Refusing payroll tests: database contains accounts outside the synthetic fixture namespace.");
  }
  const suffix = randomUUID();
  const users = ["CO_FOUNDER", "EMPLOYEE", "INTERN"].map((role, i) => ({
    id: randomUUID(), name: `Synthetic payroll ${i}`, email: `${prefix}${suffix}-${i}@example.invalid`,
    role: role as "CO_FOUNDER" | "EMPLOYEE" | "INTERN", isActive: true,
  }));
  const [founder, employee, other] = users;
  const ids = users.map((u) => u.id);
  const istDay = (month: number, day: number) => new Date(Date.UTC(2025, month - 1, day) - 330 * 60_000);
  let checks = 0;
  async function rejected(operation: () => Promise<unknown>) {
    await assert.rejects(operation);
    checks++;
  }
  try {
    await prisma.user.createMany({ data: users });
    await payroll.upsertEmployeeSalarySetting(founder, {
      userId: employee.id, baseSalary: "30000", calculationBasis: "CALENDAR_DAYS",
      effectiveDate: "2024-01-01", tdsMonthlyAmount: 100, ptMonthlyAmount: 200,
    });
    const reset = await payroll.upsertEmployeeSalarySetting(founder, {
      userId: employee.id, baseSalary: "30000", effectiveDate: "2024-01-01",
      tdsMonthlyAmount: 0, ptMonthlyAmount: 0, pfEmployeeRate: 0,
    });
    assert.equal(reset.tdsMonthlyAmount.toString(), "0");
    assert.equal(reset.ptMonthlyAmount.toString(), "0");
    assert.equal(reset.pfEmployeeRate.toString(), "0"); checks += 3;
    await rejected(() => payroll.upsertEmployeeSalarySetting(founder, { userId: employee.id, baseSalary: -1 }));
    await prisma.attendance.createMany({ data: Array.from({ length: 31 }, (_, index) => {
      const day = index + 1;
      return { userId: employee.id, date: istDay(1, day), status: day === 1 ? "ABSENT" as const : "PRESENT" as const,
        checkIn: day === 1 ? null : new Date(istDay(1, day).getTime() + 9 * 3_600_000),
        checkOut: day <= 2 ? null : new Date(istDay(1, day).getTime() + 17 * 3_600_000), durationMinutes: day <= 2 ? null : 480 };
    }) });
    await prisma.attendance.create({ data: { userId: employee.id, date: istDay(2, 1), status: "ABSENT" } });
    await prisma.leaveRequest.create({ data: { userId: employee.id, startDate: istDay(1, 0), endDate: istDay(1, 1), days: 2, type: "UNPAID", status: "APPROVED", reviewedById: founder.id } });
    const reconciliation = await payroll.reconcileMonthlyAttendance(1, 2025);
    const recon = reconciliation.reconciliations.find((r) => r.userId === employee.id)!;
    assert.equal(recon.unpaidLeaveDays, 1); checks++;
    assert.equal(recon.scheduledDays, 31); checks++;
    assert.equal(recon.missingPunches, 1); checks++;
    const draft = await payroll.generateDraftPayrollRun(founder, { month: 1, year: 2025 });
    assert.ok(draft);
    const slip = draft.payslips.find((s) => s.userId === employee.id)!;
    assert.equal(slip.unpaidAbsenceDeduction.toString(), "967.74"); checks++;
    assert.equal(slip.netSalary.toString(), "29032.26"); checks++;
    assert.equal(draft.isShadowMode, true); checks++;
    await rejected(() => payroll.updatePayrollRunStatus(founder, draft.id, "LOCKED"));
    await rejected(() => payroll.updatePayrollRunStatus(founder, draft.id, "PAID"));
    await payroll.updatePayrollRunStatus(founder, draft.id, "UNDER_REVIEW");
    await rejected(() => payroll.updatePayrollRunStatus(founder, draft.id, "APPROVED"));
    await rejected(() => payroll.getPayslipById(employee, slip.id));
    assert.equal((await payroll.getMyPayslips(employee)).length, 0); checks++;
    await rejected(() => payroll.getPayslipById(other, slip.id));
    await rejected(() => payroll.recordPayslipPayment(founder, slip.id, { status: "PAID" }));
    await prisma.attendance.update({ where: { userId_date: { userId: employee.id, date: istDay(1, 2) } }, data: { checkOut: new Date(istDay(1, 2).getTime() + 17 * 3_600_000), durationMinutes: 480 } });
    // A changed reconciliation must be regenerated before approval.
    await rejected(() => payroll.updatePayrollRunStatus(founder, draft.id, "APPROVED"));
    const corrected = await payroll.generateDraftPayrollRun(founder, { month: 1, year: 2025 });
    assert.ok(corrected);
    await payroll.updatePayrollRunStatus(founder, corrected.id, "UNDER_REVIEW");
    await payroll.updatePayrollRunStatus(founder, corrected.id, "APPROVED");
    await prisma.attendance.update({ where: { userId_date: { userId: employee.id, date: istDay(1, 3) } }, data: { status: "HALF_DAY", checkOut: new Date(istDay(1, 3).getTime() + 13 * 3_600_000), durationMinutes: 240 } });
    await rejected(() => payroll.updatePayrollRunStatus(founder, corrected.id, "LOCKED"));
    await rejected(() => payroll.updatePayrollRunStatus(employee, corrected.id, "UNDER_REVIEW"));
    const reopened = await payroll.updatePayrollRunStatus(founder, corrected.id, "UNDER_REVIEW");
    assert.equal(reopened.approvedById, null); checks++;
    assert.equal(reopened.approvedAt, null); checks++;
    assert.ok(reopened.notes?.includes("RETURNED_TO_REVIEW")); checks++;
    const revised = await payroll.generateDraftPayrollRun(founder, { month: 1, year: 2025 });
    assert.equal(revised.payslips[0].unpaidAbsenceDeduction.toString(), "1451.61"); checks++;
    await payroll.updatePayrollRunStatus(founder, corrected.id, "UNDER_REVIEW");
    await payroll.updatePayrollRunStatus(founder, corrected.id, "APPROVED");
    await payroll.updatePayrollRunStatus(founder, corrected.id, "LOCKED"); checks += 3;
    await rejected(() => payroll.updatePayrollRunStatus(founder, corrected.id, "UNDER_REVIEW"));
    await rejected(() => payroll.generateDraftPayrollRun(founder, { month: 1, year: 2025 }));
    await rejected(() => payroll.updatePayrollRunStatus(founder, corrected.id, "DRAFT"));
    await rejected(() => payroll.updatePayrollRunStatus(founder, corrected.id, "PAID"));
    await payroll.upsertEmployeeSalarySetting(founder, { userId: employee.id, baseSalary: "30000", effectiveDate: "2025-02-15" });
    await rejected(() => payroll.generateDraftPayrollRun(founder, { month: 2, year: 2025 }));
    await payroll.upsertEmployeeSalarySetting(founder, { userId: employee.id, baseSalary: "30000", effectiveDate: "2024-01-01", isShadowMode: false });
    await prisma.attendance.createMany({ data: Array.from({ length: 27 }, (_, index) => {
      const day = index + 2;
      return { userId: employee.id, date: istDay(2, day), status: "PRESENT" as const,
        checkIn: new Date(istDay(2, day).getTime() + 9 * 3_600_000), checkOut: new Date(istDay(2, day).getTime() + 17 * 3_600_000), durationMinutes: 480 };
    }) });
    const live = await payroll.generateDraftPayrollRun(founder, { month: 2, year: 2025, isShadowMode: false });
    const liveSlip = live.payslips.find((s) => s.userId === employee.id)!;
    await rejected(() => payroll.recordPayslipPayment(founder, liveSlip.id, { status: "PAID", paymentMethod: "synthetic", paymentReference: "synthetic" }));
    await payroll.updatePayrollRunStatus(founder, live.id, "UNDER_REVIEW");
    await payroll.updatePayrollRunStatus(founder, live.id, "APPROVED");
    const employeeSlip = await payroll.getPayslipById(employee, liveSlip.id);
    assert.equal(employeeSlip.userId, employee.id); checks++;
    assert.equal("totalNet" in employeeSlip.payrollRun, false); checks++;
    await payroll.updatePayrollRunStatus(founder, live.id, "LOCKED");
    await rejected(() => payroll.updatePayrollRunStatus(founder, live.id, "PAID"));
    await payroll.recordPayslipPayment(founder, liveSlip.id, { status: "PAID", paymentMethod: "synthetic", paymentReference: "synthetic-only-no-transfer" });
    await rejected(() => payroll.recordPayslipPayment(founder, liveSlip.id, { status: "UNPAID" }));
    await payroll.updatePayrollRunStatus(founder, live.id, "PAID");
    await rejected(() => payroll.updatePayrollRunStatus(founder, live.id, "DRAFT"));
    await rejected(() => payroll.generateDraftPayrollRun(founder, { month: 2, year: 2025 }));
    const concurrent = await Promise.allSettled([
      payroll.generateDraftPayrollRun(founder, { month: 3, year: 2025 }),
      payroll.generateDraftPayrollRun(founder, { month: 3, year: 2025 }),
    ]);
    assert.ok(concurrent.some((result) => result.status === "fulfilled")); checks++;
    const concurrentRun = await prisma.payrollRun.findUniqueOrThrow({ where: { month_year: { month: 3, year: 2025 } }, include: { payslips: true } });
    assert.equal(concurrentRun.payslips.length, 1); checks++;
    await rejected(() => payroll.generateDraftPayrollRun(employee, { month: 3, year: 2025 }));
    console.log(`Payroll stabilization: ${checks} assertions passed (isolated synthetic database).`);
  } finally {
    const runs = await prisma.payrollRun.findMany({ where: { createdById: founder.id }, select: { id: true } });
    await prisma.payslip.deleteMany({ where: { payrollRunId: { in: runs.map((r) => r.id) } } });
    await prisma.payrollRun.deleteMany({ where: { id: { in: runs.map((r) => r.id) } } });
    await prisma.leaveRequest.deleteMany({ where: { userId: { in: ids } } });
    await prisma.attendance.deleteMany({ where: { userId: { in: ids } } });
    await prisma.salaryRevisionHistory.deleteMany({ where: { userId: { in: ids } } });
    await prisma.employeeSalarySetting.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "Payroll regression failed"); process.exitCode = 1; });
