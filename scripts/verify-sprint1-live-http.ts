/**
 * EVOLIX OS — SPRINT 1 LIVE HTTP ENDPOINT & CONCURRENCY VERIFICATION
 * 
 * Verifies real HTTP NextRequest execution against:
 * 1. Authentication failure on unauthenticated requests (HTTP 401)
 * 2. Cross-Origin CSRF rejection (HTTP 403)
 * 3. Authoritative session-based identity resolution
 * 4. PostgreSQL concurrency protection with simultaneous requests
 * 5. Four-tag state machine rules (desk vs shared exit)
 * 6. Token rotation invalidation
 * 7. Read-only test simulation idempotency
 */

import { NextRequest } from "next/server";
import { prisma } from "../lib/db/prisma";
import { signSessionToken } from "../lib/auth/jwt";
import { SESSION_COOKIE_NAME } from "../lib/auth/session";
import { POST as handleNfcTap } from "../app/api/attendance/nfc/tap/route";
import { GET as handleNfcStatus } from "../app/api/attendance/nfc/status/route";
import { getCurrentShiftDate } from "../lib/services/attendance.service";
import { rotateNfcTagToken } from "../lib/services/nfc-attendance.service";
import { NfcTagAction, UserRole } from "@prisma/client";

async function runLiveHttpTests() {
  console.log("===============================================================================");
  console.log("     EVOLIX OS — SPRINT 1 LIVE HTTP ENDPOINTS & CONCURRENCY VERIFICATION       ");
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

  // 1. Fetch Users
  const saifUser = await prisma.user.findFirst({ where: { email: "saifuddin@evolix.io" } });
  const taikhumUser = await prisma.user.findFirst({ where: { email: "taikhum@evolix.io" } });
  if (!saifUser || !taikhumUser) {
    console.error("Test setup error: Missing users.");
    process.exit(1);
  }

  // Generate authentic signed session tokens
  const saifSessionToken = await signSessionToken({
    userId: saifUser.id,
    email: saifUser.email,
    name: saifUser.name,
    role: saifUser.role,
  });

  const taikhumSessionToken = await signSessionToken({
    userId: taikhumUser.id,
    email: taikhumUser.email,
    name: taikhumUser.name,
    role: taikhumUser.role,
  });

  // Setup Clean Test Tags
  const deskTag = await prisma.nfcTag.upsert({
    where: { token: "live_http_saif_desk_token_64_chars_hex_0123456789abcdef0123456789" },
    update: { isActive: true },
    create: {
      name: "Desk 1 — Saifuddin (Live HTTP)",
      token: "live_http_saif_desk_token_64_chars_hex_0123456789abcdef0123456789",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: saifUser.id,
      isActive: true,
    },
  });

  const exitTag = await prisma.nfcTag.upsert({
    where: { token: "live_http_exit_door_token_64_chars_hex_0123456789abcdef0123456789" },
    update: { isActive: true },
    create: {
      name: "Office Exit Door (Live HTTP)",
      token: "live_http_exit_door_token_64_chars_hex_0123456789abcdef0123456789",
      action: NfcTagAction.CHECK_OUT_ONLY,
      assignedUserId: null,
      isActive: true,
    },
  });

  // Clean attendance records for today
  const shiftDate = getCurrentShiftDate();
  await prisma.nfcScanLog.deleteMany({
    where: { userId: { in: [saifUser.id, taikhumUser.id] } },
  });
  await prisma.attendance.deleteMany({
    where: {
      userId: { in: [saifUser.id, taikhumUser.id] },
      date: shiftDate,
    },
  });

  console.log("--- 1. UNAUTHENTICATED REQUEST REJECTION ---");
  const unauthReq = new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: deskTag.token }),
  });
  const unauthRes = await handleNfcTap(unauthReq);
  assert(unauthRes.status === 401, "1.1 Request without session cookie returns HTTP 401 Unauthorized");

  console.log("\n--- 2. CROSS-ORIGIN CSRF REJECTION ---");
  const csrfReq = new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "host": "localhost:3000",
      "origin": "https://malicious-phishing-site.com",
      "cookie": `${SESSION_COOKIE_NAME}=${saifSessionToken}`,
    },
    body: JSON.stringify({ token: deskTag.token }),
  });
  const csrfRes = await handleNfcTap(csrfReq);
  assert(csrfRes.status === 403, "2.1 Cross-origin tap submission rejected with HTTP 403 Forbidden");

  console.log("\n--- 3. AUTHENTICATED REAL HTTP CHECK-IN TAP ---");
  const validTapReq = new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "host": "localhost:3000",
      "origin": "http://localhost:3000",
      "cookie": `${SESSION_COOKIE_NAME}=${saifSessionToken}`,
    },
    body: JSON.stringify({ token: deskTag.token }),
  });
  const validTapRes = await handleNfcTap(validTapReq);
  const validTapJson = await validTapRes.json();
  assert(validTapRes.status === 200, "3.1 Valid HTTP tap returns HTTP 200 OK");
  assert(validTapJson.success === true, "3.2 Response indicates success: true");
  assert(validTapJson.data?.status === "SUCCESS", "3.3 Status is SUCCESS");
  assert(validTapJson.data?.action === "CHECK_IN", "3.4 Action is CHECK_IN");

  console.log("\n--- 4. POSTGRESQL CONCURRENCY SAFETY TEST ---");
  // Execute 8 simultaneous tap requests concurrently
  const concurrentRequests = Array.from({ length: 8 }).map(() =>
    handleNfcTap(
      new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "host": "localhost:3000",
          "origin": "http://localhost:3000",
          "cookie": `${SESSION_COOKIE_NAME}=${saifSessionToken}`,
        },
        body: JSON.stringify({ token: deskTag.token }),
      })
    )
  );

  const concurrentResults = await Promise.all(concurrentRequests);
  const concurrentJsons = await Promise.all(concurrentResults.map((r) => r.json()));

  // Since Saifuddin is already checked in from Step 3, all 8 must be recognized as DUPLICATE
  const duplicateCount = concurrentJsons.filter((j) => j.data?.status === "DUPLICATE").length;
  assert(duplicateCount === 8, `4.1 All 8 concurrent race-condition taps returned DUPLICATE (actual: ${duplicateCount})`);

  // Verify only 1 database row exists
  const rows = await prisma.attendance.findMany({
    where: { userId: saifUser.id, date: shiftDate },
  });
  assert(rows.length === 1, "4.2 Database maintains exactly 1 Attendance record under concurrent load");

  console.log("\n--- 5. DESK TAGS NEVER TRIGGER CHECKOUT ---");
  // Desk tag tap when already checked in MUST NOT trigger check out
  const deskTapAgain = await handleNfcTap(
    new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "cookie": `${SESSION_COOKIE_NAME}=${saifSessionToken}`,
      },
      body: JSON.stringify({ token: deskTag.token }),
    })
  );
  const deskTapAgainJson = await deskTapAgain.json();
  assert(deskTapAgainJson.data?.action === "CHECK_IN", "5.1 Desk tag action remains CHECK_IN");
  assert(deskTapAgainJson.data?.status === "DUPLICATE", "5.2 Returns DUPLICATE without checkout");

  const recStillIn = await prisma.attendance.findUnique({
    where: { userId_date: { userId: saifUser.id, date: shiftDate } },
  });
  assert(recStillIn?.checkOut === null, "5.3 Attendance checkOut remains null (desk tag never checks out)");

  console.log("\n--- 6. SHARED EXIT TAG CHECKS OUT VIA SESSION IDENTITY ---");
  const exitReq = new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "cookie": `${SESSION_COOKIE_NAME}=${saifSessionToken}`,
    },
    body: JSON.stringify({ token: exitTag.token }),
  });
  const exitRes = await handleNfcTap(exitReq);
  const exitJson = await exitRes.json();
  assert(exitJson.success === true, "6.1 Exit tap succeeds");
  assert(exitJson.data?.action === "CHECK_OUT", "6.2 Action is CHECK_OUT");
  assert(exitJson.data?.userName === saifUser.name, "6.3 User identified strictly from session cookie");

  const recCheckedOut = await prisma.attendance.findUnique({
    where: { userId_date: { userId: saifUser.id, date: shiftDate } },
  });
  assert(!!recCheckedOut?.checkOut, "6.4 Attendance checkOut timestamp populated in PostgreSQL");

  console.log("\n--- 7. TOKEN ROTATION INVALIDATES OLD URLS ---");
  const saifAuthUser: AuthUser = {
    id: saifUser.id,
    name: saifUser.name,
    email: saifUser.email,
    role: saifUser.role,
    isActive: true,
  };
  const rotatedTag = await rotateNfcTagToken(saifAuthUser, deskTag.id);
  assert(rotatedTag.token !== deskTag.token, "7.1 Tag token changed to new high-entropy string");

  // Attempt tap with old token
  const oldTokenReq = new NextRequest("http://localhost:3000/api/attendance/nfc/tap", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "cookie": `${SESSION_COOKIE_NAME}=${saifSessionToken}`,
    },
    body: JSON.stringify({ token: deskTag.token }),
  });
  const oldTokenRes = await handleNfcTap(oldTokenReq);
  const oldTokenJson = await oldTokenRes.json();
  assert(oldTokenJson.data?.status === "REJECTED", "7.2 Old token rejected");
  assert(oldTokenJson.data?.error === "TAG_NOT_FOUND", "7.3 Old token returns TAG_NOT_FOUND");

  console.log("\n--- 8. READ-ONLY TEST SIMULATION ENDPOINT IDEMPOTENCY ---");
  const statusReq = new NextRequest(`http://localhost:3000/api/attendance/nfc/status?token=${rotatedTag.token}`, {
    method: "GET",
    headers: {
      "cookie": `${SESSION_COOKIE_NAME}=${taikhumSessionToken}`,
    },
  });
  const statusRes = await handleNfcStatus(statusReq);
  const statusJson = await statusRes.json();
  assert(statusRes.status === 200, "8.1 Status inspection returns HTTP 200");
  assert(statusJson.data?.valid === true, "8.2 Status inspection confirms tag valid");

  // Verify Taikhum still has ZERO attendance records in DB
  const taikhumRec = await prisma.attendance.findUnique({
    where: { userId_date: { userId: taikhumUser.id, date: shiftDate } },
  });
  assert(!taikhumRec, "8.3 Read-only status inspection performed ZERO database modifications");

  console.log("\n===============================================================================");
  console.log(`LIVE HTTP SUMMARY: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("===============================================================================\n");

  // Cleanup test tags
  await prisma.nfcScanLog.deleteMany({ where: { tagId: { in: [deskTag.id, exitTag.id] } } });
  await prisma.nfcTag.deleteMany({ where: { id: { in: [deskTag.id, exitTag.id] } } });
  await prisma.attendance.deleteMany({ where: { userId: { in: [saifUser.id, taikhumUser.id] } } });

  if (failed > 0) process.exit(1);
  else process.exit(0);
}

runLiveHttpTests().catch((err) => {
  console.error("Live HTTP test execution error:", err);
  process.exit(1);
});

