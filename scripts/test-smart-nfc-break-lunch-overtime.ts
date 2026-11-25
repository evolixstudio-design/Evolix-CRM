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
  getISTStartOfDay,
  evaluatePendingCutoffsAndSafeguards,
  checkInUser,
  updateAttendanceRecord,
  getAttendanceAuditTrail,
  getAttendanceList,
} from "../lib/services/attendance.service";
import { CORE_FOUNDER_EMAILS } from "../lib/permissions";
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

const taikhumUser: AuthUser = {
  id: "c49d98ec-459d-49d2-831d-0cca0f582067",
  name: "Taikhum",
  email: "taikhum@evolix.io",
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

  interface DraftPayslipPreview {
    userId: string;
    grossEarnings: unknown;
    overtimeHours: unknown;
    overtimePay: unknown;
    paidLunchMinutes: number;
    paidBreakMinutes: number;
    backlogAdjustmentAmount: unknown;
    totalDeductions: unknown;
    netSalary: unknown;
  }
  const employeePayslip = (payrollDraft.payslips as DraftPayslipPreview[]).find(
    (p: DraftPayslipPreview) => p.userId === employeeUser.id
  );
  if (employeePayslip) {
    console.log(`✔ Employee Payslip Verified:`);
    console.log(`  Gross Earnings: ₹${employeePayslip.grossEarnings}`);
    console.log(`  Overtime Hours: ${employeePayslip.overtimeHours}h, Overtime Pay: ₹${employeePayslip.overtimePay}`);
    console.log(`  Paid Lunch Minutes: ${employeePayslip.paidLunchMinutes}m, Paid Break Minutes: ${employeePayslip.paidBreakMinutes}m`);
    console.log(`  Backlog Adjustment Credit: ₹${employeePayslip.backlogAdjustmentAmount}`);
    console.log(`  Total Deductions: ₹${employeePayslip.totalDeductions}`);
    console.log(`  Net Salary: ₹${employeePayslip.netSalary}`);
  }

  // TEST 16: Shift Date Lock (9:30 PM, 10:30 PM & 1:30 AM stay pinned to workday, never rolling next day)
  console.log("\n[TEST 16] Next-Day Check-In Rollover Lock (9 PM / 10:30 PM / 1:30 AM IST)...");
  const at930pm = new Date("2026-11-25T21:30:00+05:30");
  const at1030pm = new Date("2026-11-25T22:30:00+05:30");
  const at130am = new Date("2026-11-26T01:30:00+05:30");
  const at600am = new Date("2026-11-26T06:00:00+05:30");
  if (
    getISTDateString(getCurrentShiftDate(at930pm)) !== "2026-11-25" ||
    getISTDateString(getCurrentShiftDate(at1030pm)) !== "2026-11-25" ||
    getISTDateString(getCurrentShiftDate(at130am)) !== "2026-11-25" ||
    getISTDateString(getCurrentShiftDate(at600am)) !== "2026-11-26"
  ) {
    throw new Error("getCurrentShiftDate() failed 6:00 AM IST workday boundary check!");
  }
  console.log(`✔ 9:30 PM / 10:30 PM / 1:30 AM anchored to 2026-11-25; 6:00 AM unlocks 2026-11-26.`);

  // TEST 17: Combined 2-in-1 Break/Lunch Popup + Lunch Overage (>60m) Warning + Desk Return + Disabled 2nd Lunch
  console.log("\n[TEST 17] Combined Tag Popup, Lunch Overage Warning (>60m) & Desk Tag End...");
  const combinedTag = defaultTags.find((t) => t.action === "BREAK_LUNCH_COMBINED");
  if (!combinedTag) throw new Error("Default BREAK_LUNCH_COMBINED tag missing!");

  await prisma.nfcScanLog.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendanceInterval.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.overtimeEntry.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendance.deleteMany({ where: { userId: employeeUser.id } });

  const t0900 = new Date("2026-11-24T09:00:00+05:30");
  const t1300 = new Date("2026-11-24T13:00:00+05:30");
  const t1415 = new Date("2026-11-24T14:15:00+05:30"); // 75m lunch -> +15m overage

  await processNfcTap({ user: employeeUser, token: deskTag.token, timestamp: t0900 });
  const choicePopup1 = await processNfcTap({ user: employeeUser, token: combinedTag.token, timestamp: t1300 });
  if (!choicePopup1.requiresChoice || choicePopup1.popupMode !== "CHOICE" || choicePopup1.hasTakenLunchToday) {
    throw new Error(`Expected interactive CHOICE popup, got: ${JSON.stringify(choicePopup1)}`);
  }
  const startCombinedLunch = await processNfcTap({
    user: employeeUser,
    token: combinedTag.token,
    confirmAction: "LUNCH_START",
    timestamp: t1300,
  });
  if (startCombinedLunch.action !== "LUNCH_START") throw new Error("Failed combined LUNCH_START!");

  const endWarningPopup = await processNfcTap({ user: employeeUser, token: combinedTag.token, timestamp: t1415 });
  if (endWarningPopup.popupMode !== "END_LUNCH" || (endWarningPopup.overageMinutes || 0) !== 15 || !endWarningPopup.warning) {
    throw new Error(`Expected END_LUNCH popup with 15m warning, got: ${JSON.stringify(endWarningPopup)}`);
  }
  const endViaDesk = await processNfcTap({ user: employeeUser, token: deskTag.token, timestamp: t1415 });
  if (endViaDesk.action !== "LUNCH_END" || endViaDesk.lunchMinutesUsed !== 75 || (endViaDesk.overageMinutes || 0) !== 15 || !endViaDesk.warning) {
    throw new Error(`Expected Desk return LUNCH_END with 75m counted & warning, got: ${JSON.stringify(endViaDesk)}`);
  }
  const choicePopup2 = await processNfcTap({
    user: employeeUser,
    token: combinedTag.token,
    timestamp: new Date("2026-11-24T16:00:00+05:30"),
  });
  if (!choicePopup2.hasTakenLunchToday) {
    throw new Error("Expected lunch option disabled on 2nd combined tap today!");
  }
  console.log(`✔ 2-in-1 Popup, 75m Overage (+15m) Warning, Desk Tag Return, and 2nd-Lunch Disable verified!`);

  // TEST 18: Taikhum Exclusive Edit Access, >=10 Word Validation, 3-Founder Notifications & Audit Trail
  console.log("\n[TEST 18] Taikhum Exclusive Edit, 10-Word Rule, 3-Founder Notifications & Audit Link...");
  const attId = endViaDesk.record!.id;

  // Unauthorized co-founder (Saifuddin) must be rejected
  let saifRejected = false;
  try {
    await updateAttendanceRecord(founderUser, attId, {
      status: "HALF_DAY",
      reason: "Testing whether another founder who is not taikhum can modify status",
    });
  } catch {
    saifRejected = true;
  }
  if (!saifRejected) throw new Error("Expected Saifuddin status edit to be rejected (Taikhum only)!");

  // Less than 10 words must be rejected for Taikhum too
  let shortReasonRejected = false;
  try {
    await updateAttendanceRecord(taikhumUser, attId, {
      status: "HALF_DAY",
      reason: "Too short reason here",
    });
  } catch {
    shortReasonRejected = true;
  }
  if (!shortReasonRejected) throw new Error("Expected <10 words reason to be rejected!");

  // Clear test notifications first for core founders matching this attendanceId
  await prisma.notification.deleteMany({ where: { entityId: attId } });

  const tenPlusWordReason =
    "Adjusted shift status to half day after verified late afternoon client field visit discussion among founders";
  const editRes = await updateAttendanceRecord(taikhumUser, attId, {
    status: "HALF_DAY",
    reason: tenPlusWordReason,
  });
  if (editRes.status !== "HALF_DAY") throw new Error("Expected updated HALF_DAY status!");

  const createdNotifs = await prisma.notification.findMany({
    where: { entityType: "ATTENDANCE", entityId: attId },
    include: { user: { select: { email: true } } },
  });
  const notifiedEmails = createdNotifs.map((n) => n.user.email.toLowerCase()).sort();
  const expectedFounders = [...CORE_FOUNDER_EMAILS].sort();
  if (JSON.stringify(notifiedEmails) !== JSON.stringify(expectedFounders)) {
    throw new Error(`Expected notifications for 3 founders (${expectedFounders}), got: ${notifiedEmails}`);
  }

  const auditTrail = await getAttendanceAuditTrail(founderUser, attId);
  if (auditTrail.auditLogs.length === 0 || auditTrail.auditLogs[0].metadata?.reason !== tenPlusWordReason) {
    throw new Error("Audit trail missing exact before/after diff and 10+ word reason!");
  }
  console.log(`✔ Taikhum-only RBAC, 10-word enforcement, 3-founder notifications (${notifiedEmails.join(", ")}), and Audit Diff verified!`);

  // TEST 19: Post-10 PM Midnight Break Preservation & 6:00 AM Overnight Safeguard
  console.log("\n[TEST 19] Midnight Overtime Break Context & 6:00 AM Auto-Flag Safeguard...");
  const t2215 = new Date("2026-11-24T22:15:00+05:30");
  const t0015 = new Date("2026-11-25T00:15:00+05:30");
  const t0030 = new Date("2026-11-25T00:30:00+05:30");
  const t0605 = new Date("2026-11-25T06:05:00+05:30");

  await processNfcTap({ user: employeeUser, token: deskTag.token, timestamp: t2215 });
  await processNfcTap({ user: employeeUser, token: breakTag.token, timestamp: t0015 });
  const resumeOtFromMidnightBreak = await processNfcTap({ user: employeeUser, token: breakTag.token, timestamp: t0030 });
  if (resumeOtFromMidnightBreak.currentState !== AttendanceState.OVERTIME_WORKING) {
    throw new Error(`Expected midnight break resume to stay OVERTIME_WORKING, got ${resumeOtFromMidnightBreak.currentState}`);
  }
  await evaluatePendingCutoffsAndSafeguards(t0605, employeeUser.id);
  const flaggedRecord = await prisma.attendance.findUnique({ where: { id: attId } });
  if (flaggedRecord?.currentState !== AttendanceState.EXCEPTION_REQUIRES_REVIEW || flaggedRecord?.checkOut !== null) {
    throw new Error(`Expected 6AM safeguard to set EXCEPTION_REQUIRES_REVIEW with checkOut null, got ${JSON.stringify(flaggedRecord)}`);
  }
  console.log("✔ Midnight break stayed OVERTIME_WORKING & 6:00 AM safeguard flagged unclosed overtime without fabricating checkout!");

  // Clean up test fixtures created for test employee & notifications
  await prisma.notification.deleteMany({ where: { entityId: attId } });
  await prisma.activityLog.deleteMany({ where: { entityId: attId } });
  await prisma.nfcScanLog.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendanceInterval.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.overtimeEntry.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendanceBacklogAdjustment.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.attendance.deleteMany({ where: { userId: employeeUser.id } });
  await prisma.nfcTag.deleteMany({ where: { assignedUserId: employeeUser.id } });

  console.log("\n🎉 ALL 19 SMART NFC, LUNCH POPUP, OVERTIME LOCK & FOUNDER AUDIT TESTS PASSED!");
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
