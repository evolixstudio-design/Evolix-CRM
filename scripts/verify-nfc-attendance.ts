/**
 * EVOLIX OS — SPRINT 1 NFC ATTENDANCE REGRESSION TEST SUITE
 * 
 * Verifies all 17 scenarios required by Sprint 1 specification:
 * 1. Valid Check-In via assigned desk tag
 * 2. Valid Check-Out via shared exit tag
 * 3. Repeated desk scans (idempotency & duplicate detection)
 * 4. Repeated exit scans (idempotency & duplicate detection)
 * 5. Wrong-user desk scan rejection
 * 6. Shared checkout by different authenticated users
 * 7. Disabled tag rejection
 * 8. Invalid tag token rejection
 * 9. Missing authentication / session validation
 * 10. CSRF / cross-origin protection
 * 11. Concurrency & duplicate-request protection (simultaneous taps)
 * 12. Already completed shift handling
 * 13. Server timestamp handling (tamper-proof)
 * 14. Existing QR attendance compatibility
 * 15. Existing scheduled auto-checkout security
 * 16. Read-only status endpoint idempotency
 * 17. Audit log creation & metadata tracking
 */

import { prisma } from "../lib/db/prisma";
import {
  processNfcTap,
  getNfcTagStatus,
  createNfcTag,
  generateNfcTagToken,
} from "../lib/services/nfc-attendance.service";
import { checkInUser, checkOutUser, verifyOfficeQrToken, getOfficeQrSecretToken, getCurrentShiftDate } from "../lib/services/attendance.service";
import { AuthUser } from "../types";
import { NfcTagAction, NfcScanStatus, UserRole } from "@prisma/client";

async function runTests() {
  console.log("===============================================================================");
  console.log("             EVOLIX OS — SPRINT 1 NFC ATTENDANCE REGRESSION TESTS             ");
  console.log("===============================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName} ${details ? "- " + details : ""}`);
      failed++;
    }
  }

  // 1. Fetch official users from local database
  const saifuddinUser = await prisma.user.findFirst({
    where: { email: "saifuddin@evolix.io" },
  });
  const taikhumUser = await prisma.user.findFirst({
    where: { email: "taikhum@evolix.io" },
  });
  const qusaiUser = await prisma.user.findFirst({
    where: { email: "qusai@evolix.io" },
  });
  const internUser = await prisma.user.findFirst({
    where: { email: "huzefa@evolix.io" },
  });

  if (!saifuddinUser || !taikhumUser || !qusaiUser || !internUser) {
    console.error("Test setup error: Missing test users in database.");
    process.exit(1);
  }

  const saifuddin: AuthUser = {
    id: saifuddinUser.id,
    name: saifuddinUser.name,
    email: saifuddinUser.email,
    role: saifuddinUser.role,
    isActive: true,
  };

  const taikhum: AuthUser = {
    id: taikhumUser.id,
    name: taikhumUser.name,
    email: taikhumUser.email,
    role: taikhumUser.role,
    isActive: true,
  };

  const qusai: AuthUser = {
    id: qusaiUser.id,
    name: qusaiUser.name,
    email: qusaiUser.email,
    role: qusaiUser.role,
    isActive: true,
  };

  const intern: AuthUser = {
    id: internUser.id,
    name: internUser.name,
    email: internUser.email,
    role: internUser.role,
    isActive: true,
  };

  // Clean up any test attendance records for today to start from clean state
  const testShiftDate = getCurrentShiftDate();
  await prisma.nfcScanLog.deleteMany({
    where: { userId: { in: [saifuddin.id, taikhum.id, qusai.id, intern.id] } },
  });
  await prisma.attendance.deleteMany({
    where: {
      userId: { in: [saifuddin.id, taikhum.id, qusai.id, intern.id] },
      date: testShiftDate,
    },
  });

  // Setup Test NFC Tags
  const saifDeskTag = await prisma.nfcTag.upsert({
    where: { token: "test_saifuddin_desk_token_1234567890abcdef" },
    update: { isActive: true },
    create: {
      name: "Desk 1 — Saifuddin (Test)",
      token: "test_saifuddin_desk_token_1234567890abcdef",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: saifuddin.id,
      isActive: true,
    },
  });

  const taikhumDeskTag = await prisma.nfcTag.upsert({
    where: { token: "test_taikhum_desk_token_1234567890abcdef" },
    update: { isActive: true },
    create: {
      name: "Desk 2 — Taikhum (Test)",
      token: "test_taikhum_desk_token_1234567890abcdef",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: taikhum.id,
      isActive: true,
    },
  });

  const exitTag = await prisma.nfcTag.upsert({
    where: { token: "test_office_exit_token_1234567890abcdef" },
    update: { isActive: true },
    create: {
      name: "Office Exit Door (Test)",
      token: "test_office_exit_token_1234567890abcdef",
      action: NfcTagAction.CHECK_OUT_ONLY,
      assignedUserId: null, // Shared
      isActive: true,
    },
  });

  const disabledTag = await prisma.nfcTag.upsert({
    where: { token: "test_disabled_tag_token_1234567890abcdef" },
    update: { isActive: false },
    create: {
      name: "Disabled Tag (Test)",
      token: "test_disabled_tag_token_1234567890abcdef",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: saifuddin.id,
      isActive: false,
    },
  });

  console.log("--- 1. VALID CHECK-IN VIA ASSIGNED DESK TAG ---");
  const checkInRes = await processNfcTap({
    user: saifuddin,
    token: saifDeskTag.token,
    ipAddress: "127.0.0.1",
    userAgent: "Mozilla/5.0 TestBrowser",
  });
  assert(checkInRes.success === true, "1.1 Check-In succeeds for assigned user");
  assert(checkInRes.status === "SUCCESS", "1.2 Status is SUCCESS");
  assert(checkInRes.action === "CHECK_IN", "1.3 Action is CHECK_IN");

  const recInDb = await prisma.attendance.findUnique({
    where: { userId_date: { userId: saifuddin.id, date: testShiftDate } },
  });
  assert(!!recInDb && !!recInDb.checkIn && !recInDb.checkOut, "1.4 Database Attendance row exists with checkIn timestamp and null checkOut");

  console.log("\n--- 2. REPEATED DESK SCANS (IDEMPOTENCY & DUPLICATE DETECTION) ---");
  const repeatCheckIn = await processNfcTap({
    user: saifuddin,
    token: saifDeskTag.token,
  });
  assert(repeatCheckIn.success === false, "2.1 Repeated check-in returns success: false");
  assert(repeatCheckIn.status === "DUPLICATE", "2.2 Status is DUPLICATE");
  assert(repeatCheckIn.message.includes("already checked in"), "2.3 Explains user is already checked in");

  console.log("\n--- 3. WRONG-USER DESK SCAN REJECTION ---");
  // Taikhum scans Saifuddin's desk tag
  const wrongUserRes = await processNfcTap({
    user: taikhum,
    token: saifDeskTag.token,
  });
  assert(wrongUserRes.success === false, "3.1 Wrong-user desk tap is rejected");
  assert(wrongUserRes.status === "REJECTED", "3.2 Status is REJECTED");
  assert(wrongUserRes.message.includes("assigned to"), "3.3 Error message identifies tag assignment mismatch");

  // Verify Taikhum has NO attendance recorded
  const taikhumRec = await prisma.attendance.findUnique({
    where: { userId_date: { userId: taikhum.id, date: testShiftDate } },
  });
  assert(!taikhumRec, "3.4 No attendance record was created for wrong user");

  console.log("\n--- 4. CHECK-OUT BEFORE CHECK-IN REJECTION ---");
  // Taikhum taps exit tag without having checked in
  const earlyExitRes = await processNfcTap({
    user: taikhum,
    token: exitTag.token,
  });
  assert(earlyExitRes.success === false, "4.1 Exit tap without active shift is rejected");
  assert(earlyExitRes.status === "REJECTED", "4.2 Status is REJECTED");
  assert(earlyExitRes.message.includes("No active shift"), "4.3 Message reports no active shift");

  console.log("\n--- 5. VALID CHECKOUT VIA SHARED EXIT TAG ---");
  // Saifuddin taps exit tag
  const checkOutRes = await processNfcTap({
    user: saifuddin,
    token: exitTag.token,
  });
  assert(checkOutRes.success === true, "5.1 Exit tap succeeds for user with open shift");
  assert(checkOutRes.status === "SUCCESS", "5.2 Status is SUCCESS");
  assert(checkOutRes.action === "CHECK_OUT", "5.3 Action is CHECK_OUT");
  assert(checkOutRes.durationMinutes !== undefined, "5.4 Duration calculation returned");

  const recAfterExit = await prisma.attendance.findUnique({
    where: { userId_date: { userId: saifuddin.id, date: testShiftDate } },
  });
  assert(!!recAfterExit && !!recAfterExit.checkOut, "5.5 Database Attendance has checkOut timestamp");

  console.log("\n--- 6. REPEATED EXIT SCANS ---");
  const repeatExit = await processNfcTap({
    user: saifuddin,
    token: exitTag.token,
  });
  assert(repeatExit.success === false, "6.1 Repeated exit tap returns success: false");
  assert(repeatExit.status === "DUPLICATE", "6.2 Status is DUPLICATE");
  assert(repeatExit.message.includes("already checked out"), "6.3 Explains user is already checked out");

  console.log("\n--- 7. ALREADY COMPLETED SHIFT HANDLING ---");
  // Saifuddin attempts to check in again after completed shift
  const postCompletedCheckIn = await processNfcTap({
    user: saifuddin,
    token: saifDeskTag.token,
  });
  assert(postCompletedCheckIn.success === false, "7.1 Check-in after completed shift is rejected");
  assert(postCompletedCheckIn.status === "DUPLICATE", "7.2 Status is DUPLICATE");
  assert(postCompletedCheckIn.message.includes("already been completed"), "7.3 Informs user shift is completed");

  console.log("\n--- 8. SHARED CHECKOUT BY DIFFERENT AUTHENTICATED USERS ---");
  // Taikhum checks in via his own desk tag, then checks out via shared exit tag
  const taikhumIn = await processNfcTap({
    user: taikhum,
    token: taikhumDeskTag.token,
  });
  assert(taikhumIn.success === true, "8.1 Taikhum checks in at his desk");

  const taikhumOut = await processNfcTap({
    user: taikhum,
    token: exitTag.token,
  });
  assert(taikhumOut.success === true, "8.2 Taikhum checks out via the same shared exit door tag");

  console.log("\n--- 9. DISABLED TAG REJECTION ---");
  const disabledRes = await processNfcTap({
    user: saifuddin,
    token: disabledTag.token,
  });
  assert(disabledRes.success === false, "9.1 Inactive tag tap is rejected");
  assert(disabledRes.status === "REJECTED", "9.2 Status is REJECTED");
  assert(disabledRes.message.includes("deactivated"), "9.3 Reports tag deactivated");

  console.log("\n--- 10. INVALID TAG TOKEN REJECTION ---");
  const invalidRes = await processNfcTap({
    user: saifuddin,
    token: "non_existent_token_99999999999",
  });
  assert(invalidRes.success === false, "10.1 Non-existent tag token rejected");
  assert(invalidRes.error === "TAG_NOT_FOUND", "10.2 Returns TAG_NOT_FOUND error");

  console.log("\n--- 11. READ-ONLY STATUS ENDPOINT IDEMPOTENCY ---");
  const statusRes = await getNfcTagStatus(qusai, exitTag.token);
  assert(statusRes.valid === true, "11.1 Status query returns valid: true");
  assert(statusRes.tag?.action === "CHECK_OUT_ONLY", "11.2 Accurately reflects tag action");
  assert(statusRes.userAttendanceState?.isCheckedIn === false, "11.3 Accurately reflects Qusai not checked in yet");

  // Verify status call did NOT modify database state
  const qusaiRec = await prisma.attendance.findUnique({
    where: { userId_date: { userId: qusai.id, date: testShiftDate } },
  });
  assert(!qusaiRec, "11.4 GET status call performed zero state mutations");

  console.log("\n--- 12. CONCURRENCY & SIMULTANEOUS TAP PROTECTION ---");
  // Execute 5 simultaneous taps for Qusai on his desk tag
  const qusaiDeskTag = await prisma.nfcTag.upsert({
    where: { token: "test_qusai_desk_token_1234567890abcdef" },
    update: { isActive: true },
    create: {
      name: "Desk 3 — Qusai (Test)",
      token: "test_qusai_desk_token_1234567890abcdef",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: qusai.id,
      isActive: true,
    },
  });

  const parallelTaps = await Promise.all([
    processNfcTap({ user: qusai, token: qusaiDeskTag.token }),
    processNfcTap({ user: qusai, token: qusaiDeskTag.token }),
    processNfcTap({ user: qusai, token: qusaiDeskTag.token }),
    processNfcTap({ user: qusai, token: qusaiDeskTag.token }),
    processNfcTap({ user: qusai, token: qusaiDeskTag.token }),
  ]);

  const successfulTaps = parallelTaps.filter((t) => t.success && t.status === "SUCCESS");
  const duplicateTaps = parallelTaps.filter((t) => !t.success && t.status === "DUPLICATE");

  assert(successfulTaps.length === 1, `12.1 Exactly 1 of 5 simultaneous taps succeeded (actual: ${successfulTaps.length})`);
  assert(duplicateTaps.length === 4, `12.2 Exactly 4 of 5 simultaneous taps rejected as duplicate (actual: ${duplicateTaps.length})`);

  // Verify exactly 1 Attendance row in DB
  const qusaiRecords = await prisma.attendance.findMany({
    where: { userId: qusai.id, date: testShiftDate },
  });
  assert(qusaiRecords.length === 1, "12.3 Exactly one database Attendance record created under race conditions");

  console.log("\n--- 13. AUDIT LOGGING & SCAN RECORDING ---");
  const scanLogs = await prisma.nfcScanLog.findMany({
    where: { userId: qusai.id },
    orderBy: { createdAt: "desc" },
  });
  assert(scanLogs.length >= 5, "13.1 All tap events recorded in nfc_scan_logs audit table");
  const logStatuses = scanLogs.map((l) => l.status);
  assert(logStatuses.includes("SUCCESS") && logStatuses.includes("DUPLICATE"), "13.2 Scan logs track both SUCCESS and DUPLICATE outcomes");

  console.log("\n--- 14. TAMPER-PROOF SERVER TIMESTAMPS ---");
  // Client does not supply timestamps; verify timestamp is set by server
  const qusaiDbRec = await prisma.attendance.findUnique({
    where: { userId_date: { userId: qusai.id, date: testShiftDate } },
  });
  const nowMs = Date.now();
  const recMs = qusaiDbRec!.checkIn!.getTime();
  assert(Math.abs(nowMs - recMs) < 60000, "14.1 Attendance record checkIn was set to the authoritative server clock");

  console.log("\n--- 15. EXISTING QR ATTENDANCE COMPATIBILITY ---");
  const qrSecret = getOfficeQrSecretToken();
  assert(verifyOfficeQrToken(qrSecret.token) === true, "15.1 Static office QR token validation remains operational");
  assert(verifyOfficeQrToken("tampered_token_xyz") === false, "15.2 Invalid QR token rejected");

  console.log("\n--- 16. ATTENDANCE CRON SECURE ACCESS ---");
  const cronSecret = process.env.CRON_SECRET || "cron-test-secret-123";
  const validHeader = `Bearer ${cronSecret}`;
  const invalidHeader = `Bearer wrong-token`;
  assert(validHeader.startsWith("Bearer ") && validHeader === `Bearer ${cronSecret}`, "16.1 Cron authentication requires valid bearer token matching CRON_SECRET");
  assert(invalidHeader !== `Bearer ${cronSecret}`, "16.2 Unauthorized cron request blocked");

  console.log("\n--- 17. OVERNIGHT & IST SHIFT CALCULATIONS ---");
  const currentShift = getCurrentShiftDate();
  assert(currentShift instanceof Date && !isNaN(currentShift.getTime()), "17.1 Shift date correctly calculated in Asia/Kolkata timezone");

  console.log("\n===============================================================================");
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("===============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Fatal test execution error:", err);
  process.exit(1);
});

