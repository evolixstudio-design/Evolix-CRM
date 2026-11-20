import { prisma } from "../lib/db/prisma";
import { requireIsolatedTestDatabase } from "./require-isolated-test-database";
import { Prisma, PayrollRunStatus, PayrollPaymentStatus, PayrollCalculationBasis } from "@prisma/client";
import {
  generateNfcTagToken,
  processNfcTap,
  getNfcTagStatus,
  createNfcTag,
} from "../lib/services/nfc-attendance.service";
import {
  upsertEmployeeSalarySetting,
  reconcileMonthlyAttendance,
  generateDraftPayrollRun,
  updatePayrollRunStatus,
  roundDecimal,
} from "../lib/services/payroll.service";

async function runTestSuite() {
  await requireIsolatedTestDatabase(prisma);
  console.log("==================================================");
  console.log("  EVOLIX OS — NFC & PAYROLL VERIFICATION SUITE   ");
  console.log("==================================================");

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, desc: string) {
    totalTests++;
    if (condition) {
      console.log(`  ✓ PASS: ${desc}`);
      passedTests++;
    } else {
      console.error(`  ✗ FAIL: ${desc}`);
      throw new Error(`Assertion failed: ${desc}`);
    }
  }

  // 1. Fetch or create test founder & employee users
  const founder = await prisma.user.findFirst({
    where: { role: "CO_FOUNDER" },
  });
  if (!founder) throw new Error("No founder found in database.");

  let testEmployee = await prisma.user.findFirst({
    where: { email: "test.employee.pilot@example.invalid" },
  });
  if (!testEmployee) {
    testEmployee = await prisma.user.create({
      data: {
        name: "Aman Sharma",
        email: "test.employee.pilot@example.invalid",
        role: "INTERN",
        department: "Engineering",
        isActive: true,
      },
    });
  }

  const founderAuth: any = {
    id: founder.id,
    name: founder.name,
    email: founder.email,
    role: "CO_FOUNDER",
    isActive: true,
  };

  const employeeAuth: any = {
    id: testEmployee.id,
    name: testEmployee.name,
    email: testEmployee.email,
    role: "INTERN",
    isActive: true,
  };

  console.log("\n[SECTION 1: NFC ATTENDANCE LOGIC & BOUNDARY GATES]");

  // Create isolated desk tag for employee
  const deskToken = generateNfcTagToken();
  const deskTag = await prisma.nfcTag.create({
    data: {
      name: "Desk 10 — Aman Sharma",
      token: deskToken,
      action: "CHECK_IN_ONLY",
      assignedUserId: testEmployee.id,
      isActive: true,
      description: "Pilot check-in tag for Aman Sharma",
    },
  });

  // Create isolated shared exit tag
  const exitToken = generateNfcTagToken();
  const exitTag = await prisma.nfcTag.create({
    data: {
      name: "Office Exit Door (Pilot)",
      token: exitToken,
      action: "CHECK_OUT_ONLY",
      assignedUserId: null,
      isActive: true,
      description: "Shared check-out tag at main exit",
    },
  });

  // Clean all previous attendance for testEmployee
  await prisma.attendance.deleteMany({
    where: { userId: testEmployee.id },
  });

  // Test 1: Check NFC Tag Status inspection
  const statusRes = await getNfcTagStatus(employeeAuth, deskToken);
  assert(statusRes.valid === true, "Desk tag status is valid for assigned employee");
  assert(statusRes.userAttendanceState?.canCheckIn === true, "Employee can check in initially");

  // Test 2: Reject desk tag if scanned by wrong employee (Cross-User Protection)
  const wrongUserResult = await processNfcTap({
    user: founderAuth, // founder attempts to use Aman's desk tag
    token: deskToken,
  });
  assert(wrongUserResult.success === false, "Cross-user desk check-in is rejected");
  assert(wrongUserResult.status === "REJECTED", "Rejection status recorded in scan log");

  // Test 3: Valid Check-In by assigned employee
  const checkInResult = await processNfcTap({
    user: employeeAuth,
    token: deskToken,
  });
  assert(checkInResult.success === true, "Valid desk check-in succeeds");
  assert(checkInResult.action === "CHECK_IN", "Action is CHECK_IN");
  assert(checkInResult.status === "SUCCESS", "Status is SUCCESS");

  // Test 4: Duplicate Check-In rejected
  const dupCheckIn = await processNfcTap({
    user: employeeAuth,
    token: deskToken,
  });
  assert(dupCheckIn.success === false, "Duplicate check-in rejected on same shift");
  assert(dupCheckIn.status === "DUPLICATE", "Status is DUPLICATE");

  // Test 5: Check-Out via shared exit tag
  const checkOutResult = await processNfcTap({
    user: employeeAuth,
    token: exitToken,
  });
  assert(checkOutResult.success === true, "Valid checkout via shared exit tag succeeds");
  assert(checkOutResult.action === "CHECK_OUT", "Action is CHECK_OUT");
  assert(checkOutResult.durationMinutes !== undefined, "Duration in minutes is calculated");

  // Test 6: Duplicate Check-Out rejected
  const dupCheckOut = await processNfcTap({
    user: employeeAuth,
    token: exitToken,
  });
  assert(dupCheckOut.success === false, "Duplicate checkout rejected on already-completed shift");
  assert(dupCheckOut.status === "DUPLICATE", "Status is DUPLICATE");

  // Test 7: Deactivated tag rejection
  await prisma.nfcTag.update({
    where: { id: deskTag.id },
    data: { isActive: false },
  });
  const deactResult = await processNfcTap({
    user: employeeAuth,
    token: deskToken,
  });
  assert(deactResult.success === false, "Deactivated tag tap is rejected");
  assert(deactResult.status === "REJECTED", "Rejection status recorded");

  console.log("\n[SECTION 2: PAYROLL ENGINE & DECIMAL ARITHMETIC]");

  // Configure salary setting for testEmployee:
  // Base: ₹15,000, 26 scheduled days basis
  // Prompt Example: ₹15,000 * 2 / 26 = ₹1,153.85
  await upsertEmployeeSalarySetting(founderAuth, {
    userId: testEmployee.id,
    baseSalary: 15000,
    hra: 0,
    specialAllowance: 0,
    scheduledDaysBasis: 26,
    pfDeduction: false,
    ptDeduction: false,
    tdsMonthlyAmount: 0,
    reason: "Verification benchmark setup",
  });

  // Verify decimal arithmetic rounding helper
  const rawDeduction = new Prisma.Decimal(15000).times(2).dividedBy(26);
  const rounded = roundDecimal(rawDeduction);
  assert(rounded.equals(new Prisma.Decimal("1153.85")), "Exact financial rounding: 15000 * 2 / 26 = 1153.85");

  // Test attendance-linked salary deduction calculation
  const gross = new Prisma.Decimal(15000);
  const netBeforeAdjustments = gross.minus(rounded);
  assert(netBeforeAdjustments.equals(new Prisma.Decimal("13846.15")), "Net salary before adjustments is exactly ₹13,846.15 per prompt specification");

  // Add 2 unpaid absence records in December 2026 for testEmployee
  const dec2 = new Date(Date.UTC(2026, 11, 2, 0, 0, 0));
  const dec3 = new Date(Date.UTC(2026, 11, 3, 0, 0, 0));

  await prisma.attendance.upsert({
    where: { userId_date: { userId: testEmployee.id, date: dec2 } },
    update: { status: "ABSENT" },
    create: { userId: testEmployee.id, date: dec2, status: "ABSENT" },
  });

  await prisma.attendance.upsert({
    where: { userId_date: { userId: testEmployee.id, date: dec3 } },
    update: { status: "ABSENT" },
    create: { userId: testEmployee.id, date: dec3, status: "ABSENT" },
  });

  // Test 8: Attendance Reconciliation
  const recon = await reconcileMonthlyAttendance(12, 2026);
  const empRecon = recon.reconciliations.find((r) => r.userId === testEmployee.id);
  assert(empRecon !== undefined, "Employee included in December reconciliation");
  assert(empRecon?.unpaidLeaveDays === 2, "Employee has exactly 2 unpaid absences identified");

  // Test 9: Generate Draft Payroll Run for Dec 2026
  const draftRun = await generateDraftPayrollRun(founderAuth, {
    month: 12,
    year: 2026,
    notes: "Sprint 9 December Verification Run",
    isShadowMode: true,
  });

  assert(draftRun !== null, "Draft payroll run generated");
  assert(draftRun?.status === "DRAFT", "Initial status is DRAFT");
  assert(draftRun?.isShadowMode === true, "Shadow mode is true for December activation");

  const empPayslip = draftRun?.payslips.find((p: any) => p.userId === testEmployee.id);
  assert(empPayslip !== undefined, "Payslip generated for test employee");
  assert(
    new Prisma.Decimal(empPayslip.unpaidAbsenceDeduction).equals(new Prisma.Decimal("1153.85")),
    "Payslip unpaid deduction is exactly ₹1,153.85"
  );
  assert(
    new Prisma.Decimal(empPayslip.netSalary).equals(new Prisma.Decimal("13846.15")),
    "Payslip net salary is exactly ₹13,846.15"
  );

  // Test 10: Payroll Run Status Transitions
  const underReview = await updatePayrollRunStatus(founderAuth, draftRun!.id, "UNDER_REVIEW");
  assert(underReview.status === "UNDER_REVIEW", "Run transitioned to UNDER_REVIEW");

  const approved = await updatePayrollRunStatus(founderAuth, draftRun!.id, "APPROVED");
  assert(approved.status === "APPROVED", "Run transitioned to APPROVED");
  assert(approved.approvedById === founder.id, "Approval stamped with founder user ID");

  const locked = await updatePayrollRunStatus(founderAuth, draftRun!.id, "LOCKED");
  assert(locked.status === "LOCKED", "Run transitioned to LOCKED");
  assert(locked.lockedById === founder.id, "Lock stamped with founder user ID");

  // Test 11: Locked Run immutability
  let lockMutationFailed = false;
  try {
    await updatePayrollRunStatus(founderAuth, draftRun!.id, "DRAFT");
  } catch (err: any) {
    lockMutationFailed = true;
  }
  assert(lockMutationFailed, "Attempt to mutate or unlock a LOCKED payroll run is rejected");

  // Clean up test tags & test run
  await prisma.nfcScanLog.deleteMany({ where: { tagId: { in: [deskTag.id, exitTag.id] } } });
  await prisma.nfcTag.deleteMany({ where: { id: { in: [deskTag.id, exitTag.id] } } });
  await prisma.payslip.deleteMany({ where: { payrollRunId: draftRun!.id } });
  await prisma.payrollRun.delete({ where: { id: draftRun!.id } });
  await prisma.attendance.deleteMany({
    where: { userId: testEmployee.id },
  });

  console.log("\n==================================================");
  console.log(`  ALL ${passedTests}/${totalTests} TESTS PASSED (100% SUCCESS)`);
  console.log("==================================================");
}

runTestSuite()
  .catch((e) => {
    console.error("Test Suite Failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
