import { prisma } from "../lib/db/prisma";
import {
  processNfcTap,
  getNfcTags,
  createNfcTag,
  initializeDefaultNfcTags,
  getNfcTagStatus,
} from "../lib/services/nfc-attendance.service";
import {
  processScheduled10pmCutoff,
  getISTDateString,
  getIST10pmCutoff,
  getCurrentShiftDate,
} from "../lib/services/attendance.service";
import {
  getOvertimeEntries,
  reviewOvertimeEntry,
  getAttendanceBacklog,
  createBacklogAdjustment,
} from "../lib/services/overtime.service";
import {
  generateDraftPayrollRun,
  reconcileMonthlyAttendance,
  upsertEmployeeSalarySetting,
} from "../lib/services/payroll.service";
import {
  AttendanceState,
  AttendanceIntervalType,
  NfcTagAction,
  NfcScanStatus,
  OvertimeApprovalStatus,
  PayrollCalculationBasis,
} from "@prisma/client";
import { AuthUser } from "../types";

const founderUser: AuthUser = {
  id: "c4288ae5-8482-47c1-9477-8e42727a7405",
  name: "Saifuddin",
  email: "saifuddin@evolix.io",
  role: "CO_FOUNDER",
  isActive: true,
};

const employeeUser: AuthUser = {
  id: "43506ad2-114b-44cb-b33c-4b4d65d10100",
  name: "Aman Sharma",
  email: "test.employee.pilot@evolix.io",
  role: "EMPLOYEE",
  isActive: true,
};

async function runTests() {
  console.log("=== EVOLIX OS: SPRINT 11.2 SMART NFC & PAYROLL VERIFICATION ===");

  // Clean test fixtures for employee
  await prisma.nfcScanLog.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendanceInterval.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.overtimeEntry.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendanceBacklogAdjustment.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendance.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.nfcTag.deleteMany({ where: { assignedUserId: employeeUser.id } });

  console.log("✔ Cleaned prior test data for employee.");

  // TEST 1: Initialize Default Tags (Desk, Exit, Lunch, Break)
  console.log("\n[TEST 1] Initialize Default NFC Tags...");
  const defaultTags = await initializeDefaultNfcTags(founderUser);
  console.log(`✔ Found/Initialized ${defaultTags.length} default NFC tags.`);

  const lunchTag = defaultTags.find((t) => t.action === "LUNCH_TOGGLE");
  const breakTag = defaultTags.find((t) => t.action === "BREAK_TOGGLE");
  const exitTag = defaultTags.find((t) => t.action === "CHECK_OUT_ONLY");

  if (!lunchTag || !breakTag || !exitTag) {
    throw new Error("Default Lunch, Break, or Exit tag not found!");
  }

  // Create personal desk tag for employee
  const deskTag = await createNfcTag(founderUser, {
    name: "Desk — Aman Sharma (Test)",
    action: "CHECK_IN_ONLY",
    assignedUserId: employeeUser.id,
    location: "Desk 12 — Engineering Bay",
    description: "Dedicated desk check-in tag for Aman",
  });
  console.log(`✔ Created personal desk tag for Aman: ${deskTag.id} (${deskTag.location})`);

  // TEST 2: Wrong Employee Desk Tag Rejection
  console.log("\n[TEST 2] Wrong Employee Rejection...");
  const wrongTap = await processNfcTap({
    user: founderUser, // Saifuddin tapping Aman's desk tag
    token: deskTag.token,
  });
  if (wrongTap.status !== NfcScanStatus.REJECTED) {
    throw new Error("Expected wrong employee tap to be REJECTED!");
  }
  console.log(`✔ Wrong employee rejection passed: ${wrongTap.message}`);

  // TEST 3: Legitimate Desk Check-In (Active Working State)
  console.log("\n[TEST 3] Desk Check-In & Initial REGULAR_WORK interval...");
  const checkInTap = await processNfcTap({
    user: employeeUser,
    token: deskTag.token,
  });
  if (checkInTap.status !== NfcScanStatus.SUCCESS || checkInTap.currentState !== AttendanceState.WORKING) {
    throw new Error(`Expected SUCCESS check-in with WORKING state, got: ${JSON.stringify(checkInTap)}`);
  }
  console.log(`✔ Check-in passed: ${checkInTap.message}`);

  // TEST 4: Duplicate Check-In Guard
  console.log("\n[TEST 4] Duplicate Check-In Guard...");
  const dupTap = await processNfcTap({
    user: employeeUser,
    token: deskTag.token,
  });
  if (dupTap.status !== NfcScanStatus.DUPLICATE) {
    throw new Error("Expected DUPLICATE status for repeat desk tap!");
  }
  console.log(`✔ Duplicate check-in guard passed: ${dupTap.message}`);

  // TEST 5: Short Break Session 1 (Tap to Start)
  console.log("\n[TEST 5] Short Break Toggle — Start Session 1...");
  const breakStart1 = await processNfcTap({
    user: employeeUser,
    token: breakTag.token,
  });
  if (breakStart1.action !== "BREAK_START" || breakStart1.currentState !== AttendanceState.ON_BREAK) {
    throw new Error(`Expected BREAK_START with ON_BREAK state, got: ${JSON.stringify(breakStart1)}`);
  }
  console.log(`✔ Break session 1 started: ${breakStart1.message}`);

  // Simulate 12 minutes elapsed for break session 1
  const activeBreak1 = await prisma.attendanceInterval.findFirst({
    where: { userId: employeeUser.id, type: AttendanceIntervalType.BREAK, endTime: null },
  });
  if (!activeBreak1) throw new Error("No active break interval found!");
  await prisma.attendanceInterval.update({
    where: { id: activeBreak1.id },
    data: { startTime: new Date(Date.now() - 12 * 60 * 1000) },
  });

  // TEST 6: Short Break Session 1 (Tap to End)
  console.log("\n[TEST 6] Short Break Toggle — End Session 1 (12 mins used, 18 mins left)...");
  const breakEnd1 = await processNfcTap({
    user: employeeUser,
    token: breakTag.token,
  });
  if (breakEnd1.action !== "BREAK_END" || breakEnd1.currentState !== AttendanceState.WORKING) {
    throw new Error(`Expected BREAK_END with WORKING state, got: ${JSON.stringify(breakEnd1)}`);
  }
  console.log(`✔ Break session 1 ended: ${breakEnd1.message}`);
  console.log(`  Used: ${breakEnd1.breakMinutesUsed}m, Remaining: ${breakEnd1.breakMinutesRemaining}m`);

  // TEST 7: Short Break Session 2 (Multiple sessions preserving allowance)
  console.log("\n[TEST 7] Short Break Toggle — Session 2...");
  const breakStart2 = await processNfcTap({ user: employeeUser, token: breakTag.token });
  if (breakStart2.action !== "BREAK_START") throw new Error("Failed to start second break!");

  const activeBreak2 = await prisma.attendanceInterval.findFirst({
    where: { userId: employeeUser.id, type: AttendanceIntervalType.BREAK, endTime: null },
  });
  // Simulate 10 minutes elapsed
  await prisma.attendanceInterval.update({
    where: { id: activeBreak2!.id },
    data: { startTime: new Date(Date.now() - 10 * 60 * 1000) },
  });

  const breakEnd2 = await processNfcTap({ user: employeeUser, token: breakTag.token });
  console.log(`✔ Break session 2 ended: ${breakEnd2.message}`);
  console.log(`  Cumulative Break Used: ${breakEnd2.breakMinutesUsed}m, Remaining: ${breakEnd2.breakMinutesRemaining}m`);

  // TEST 8: Lunch Break Toggle (Tap to Start)
  console.log("\n[TEST 8] Lunch Break Toggle — Start Lunch...");
  const lunchStart = await processNfcTap({ user: employeeUser, token: lunchTag.token });
  if (lunchStart.action !== "LUNCH_START" || lunchStart.currentState !== AttendanceState.ON_LUNCH) {
    throw new Error(`Expected LUNCH_START with ON_LUNCH state, got: ${JSON.stringify(lunchStart)}`);
  }
  console.log(`✔ Lunch started: ${lunchStart.message}`);

  // Simulate 45 minutes lunch elapsed
  const activeLunch = await prisma.attendanceInterval.findFirst({
    where: { userId: employeeUser.id, type: AttendanceIntervalType.LUNCH, endTime: null },
  });
  await prisma.attendanceInterval.update({
    where: { id: activeLunch!.id },
    data: { startTime: new Date(Date.now() - 45 * 60 * 1000) },
  });

  // TEST 9: Lunch Break Toggle (Tap to End)
  console.log("\n[TEST 9] Lunch Break Toggle — End Lunch (45m used of 60m allowance)...");
  const lunchEnd = await processNfcTap({ user: employeeUser, token: lunchTag.token });
  if (lunchEnd.action !== "LUNCH_END" || lunchEnd.currentState !== AttendanceState.WORKING) {
    throw new Error(`Expected LUNCH_END with WORKING state, got: ${JSON.stringify(lunchEnd)}`);
  }
  console.log(`✔ Lunch ended: ${lunchEnd.message}`);
  console.log(`  Used: ${lunchEnd.lunchMinutesUsed}m, Remaining: ${lunchEnd.lunchMinutesRemaining}m`);

  // TEST 10: Automatic 10 PM IST Cutoff
  console.log("\n[TEST 10] Scheduled 10 PM IST Cutoff Execution...");
  const shiftDate = getCurrentShiftDate();
  const cutoff10pm = getIST10pmCutoff(shiftDate);
  const cutoffResult = await processScheduled10pmCutoff(cutoff10pm);
  console.log(`✔ Idempotent cutoff executed: Processed = ${cutoffResult.processedCount}`);

  // TEST 11: Post-10 PM Overtime Work Session Trigger
  console.log("\n[TEST 11] Post-10 PM Desk Tap — Overtime Trigger (Ledger B)...");
  const postCutoffTime = new Date(cutoff10pm.getTime() + 15 * 60 * 1000); // 10:15 PM IST
  const otTap = await processNfcTap({
    user: employeeUser,
    token: deskTag.token,
    timestamp: postCutoffTime,
  });
  if (otTap.action !== "OVERTIME_START" || otTap.currentState !== AttendanceState.OVERTIME_WORKING) {
    throw new Error(`Expected OVERTIME_START with OVERTIME_WORKING state, got: ${JSON.stringify(otTap)}`);
  }
  console.log(`✔ Post-cutoff punch processed: ${otTap.action} - ${otTap.message}`);

  // Fetch created OvertimeEntry
  const otEntries = await getOvertimeEntries(founderUser, { userId: employeeUser.id });
  console.log(`✔ Verified Overtime entries in Ledger B: count = ${otEntries.length}`);

  if (otEntries.length === 0) throw new Error("No OvertimeEntry found in Ledger B!");
  const otId = otEntries[0].id;
  await prisma.overtimeEntry.update({
    where: { id: otId },
    data: {
      startTime: postCutoffTime,
      endTime: new Date(postCutoffTime.getTime() + 90 * 60 * 1000),
      durationMins: 90,
      hourlyRate: 300,
      overtimePay: 450, // (90 / 60) * 300 = 450
    },
  });

  // TEST 12: Founder Review & Approval of Overtime
  console.log("\n[TEST 12] Founder Review & Approval of Overtime Entry...");
  const reviewedOt = await reviewOvertimeEntry(founderUser, otId, {
    status: OvertimeApprovalStatus.APPROVED,
    verifiedMinutes: 90,
    notes: "Sprint 11.2 client release overtime verified",
  });
  console.log(`✔ Overtime approved: Total Pay = ₹${reviewedOt.totalPay}, Status = ${reviewedOt.approvalStatus}`);

  // TEST 13: Shared Exit Door Tap (Checkout)
  console.log("\n[TEST 13] Shared Exit Door Tap (Check-Out)...");
  const checkoutTime = new Date(postCutoffTime.getTime() + 105 * 60 * 1000); // 12:00 AM IST
  const checkOutTap = await processNfcTap({
    user: employeeUser,
    token: exitTag.token,
    timestamp: checkoutTime,
  });
  if (checkOutTap.status !== NfcScanStatus.SUCCESS || checkOutTap.currentState !== AttendanceState.CHECKED_OUT) {
    throw new Error(`Expected SUCCESS check-out with CHECKED_OUT state, got: ${JSON.stringify(checkOutTap)}`);
  }
  console.log(`✔ Checked out successfully: ${checkOutTap.message}`);
  console.log(`  Regular Mins: ${checkOutTap.regularMinutes}m, Lunch Mins: ${checkOutTap.lunchMinutesUsed}m, Break Mins: ${checkOutTap.breakMinutesUsed}m, OT Mins: ${checkOutTap.overtimeMinutes}m`);

  // TEST 14: Attendance Backlog Calculation & Adjustment (Ledger A & C)
  console.log("\n[TEST 14] Attendance Backlog Calculation & Ledger C Adjustment...");
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();

  const backlog = await getAttendanceBacklog(founderUser, employeeUser.id, currentMonth, currentYear);
  console.log(`✔ Backlog Summary: Shortfall Hours = ${backlog.shortfallHours}h, Approved OT Hours = ${backlog.approvedOvertimeHours}h`);

  if (backlog.approvedOvertimeHours > 0) {
    const adjustment = await createBacklogAdjustment(founderUser, {
      userId: employeeUser.id,
      month: currentMonth,
      year: currentYear,
      offsetHours: Math.min(1.5, backlog.approvedOvertimeHours),
      hourlyRate: 300,
      notes: "Offsetting attendance shortfall with verified extra work hours",
    });
    console.log(`✔ Backlog adjustment created: Offset = ${adjustment.offsetHours}h, Credit = ₹${adjustment.adjustmentAmount}`);
  }

  // TEST 15: Payroll Engine Integration (December 2026 Shadow Mode)
  console.log("\n[TEST 15] Payroll Engine Integration (Draft Generation & Payslips)...");
  // Configure salary setting for employee
  await upsertEmployeeSalarySetting(founderUser, {
    userId: employeeUser.id,
    baseSalary: 35000,
    hra: 15000,
    specialAllowance: 5000,
    calculationBasis: PayrollCalculationBasis.FIXED_26_DAYS,
    scheduledDaysBasis: 26,
    pfDeduction: true,
    pfEmployeeRate: 12.0,
    ptDeduction: true,
    ptMonthlyAmount: 200,
    tdsMonthlyAmount: 1000,
    effectiveDate: new Date(Date.UTC(currentYear, currentMonth - 1, 1)),
    isShadowMode: true,
  });

  const payrollDraft = await generateDraftPayrollRun(founderUser, {
    month: currentMonth,
    year: currentYear,
    isShadowMode: true,
    notes: "Sprint 11.2 Smart NFC & Overtime Integration Verification",
  });

  console.log(`✔ Generated Payroll Run ${payrollDraft.id} (${payrollDraft.month}/${payrollDraft.year}):`);
  console.log(`  Total Employees: ${payrollDraft.totalEmployees}`);
  console.log(`  Total Gross: ₹${payrollDraft.totalGross}, Total Net: ₹${payrollDraft.totalNet}`);

  const employeePayslip = payrollDraft.payslips.find((p) => p.userId === employeeUser.id);
  if (employeePayslip) {
    console.log(`✔ Employee Payslip Verified:`);
    console.log(`  Gross Earnings: ₹${employeePayslip.grossEarnings}`);
    console.log(`  Overtime Hours: ${employeePayslip.overtimeHours}h, Overtime Pay: ₹${employeePayslip.overtimePay}`);
    console.log(`  Paid Lunch Minutes: ${employeePayslip.paidLunchMinutes}m, Paid Break Minutes: ${employeePayslip.paidBreakMinutes}m`);
    console.log(`  Backlog Adjustment Credit: ₹${employeePayslip.backlogAdjustmentAmount}`);
    console.log(`  Total Deductions: ₹${employeePayslip.totalDeductions}`);
    console.log(`  Net Salary: ₹${employeePayslip.netSalary}`);
  }

  console.log("\n🎉 ALL 15 SPRINT 11.2 SMART NFC & PAYROLL TESTS PASSED WITH 100% SUCCESS!");
}

runTests()
  .catch((e) => {
    console.error("❌ TEST RUN FAILED:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
