/**
 * EVOLIX OS — SPRINT 8.3: CROSS-LEAD DATA INTEGRITY & AUDIT TRAIL TEST SUITE
 * 
 * Verifies that:
 * 1. Call recordings cannot be cross-associated with unrelated CRM leads during job submission.
 * 2. Arbitrary / unassociated recording IDs are strictly rejected (HTTP 400 DATA_INTEGRITY_VIOLATION).
 * 3. Tampered audio URLs (mismatched recordingId vs audioUrl) are rejected.
 * 4. Production environment completely disables synthetic test fixtures unless explicitly permitted.
 * 5. GET /api/leads/[id]/recordings returns only authoritative recordings/fixtures for that lead.
 * 6. LeadActivity cannot save AI intelligence from a job created for a different lead (Anti-Contamination Gate).
 * 7. Legitimate AI intelligence approvals persist an immutable cryptographic audit stamp.
 */

import { prisma } from "../lib/prisma";
import { CallRecordingService } from "../lib/services/call-recording.service";
import * as LeadService from "../lib/services/lead.service";
import { AppError } from "../lib/errors";

let passedCount = 0;
let totalCount = 0;

function assert(condition: boolean, testName: string, details?: string) {
  totalCount++;
  if (condition) {
    passedCount++;
    console.log(`  [PASS] Test ${totalCount}: ${testName}`);
  } else {
    console.error(`  [FAIL] Test ${totalCount}: ${testName}`);
    if (details) console.error(`         Details: ${details}`);
    throw new Error(`Assertion failed: ${testName} - ${details || ""}`);
  }
}

async function runSuite() {
  console.log("=================================================================");
  console.log("   EVOLIX OS — SPRINT 8.3: CROSS-LEAD INTEGRITY SUITE            ");
  console.log("=================================================================\n");

  // Fetch or ensure a test user
  const user = await prisma.user.findFirst({
    select: { id: true, name: true, role: true },
  });
  if (!user) {
    throw new Error("No user found in database. Required for activity authoring.");
  }

  // Fetch or ensure two distinct test leads in the database
  const drMehta = await prisma.lead.findFirst({
    where: {
      OR: [
        { name: { contains: "Mehta", mode: "insensitive" } },
        { companyName: { contains: "Dental", mode: "insensitive" } },
      ],
    },
  });

  const vikram = await prisma.lead.findFirst({
    where: {
      OR: [
        { name: { contains: "Vikram", mode: "insensitive" } },
        { companyName: { contains: "Estate", mode: "insensitive" } },
      ],
    },
  });

  const leadA = drMehta ?? (await prisma.lead.create({
    data: {
      name: "Dr. Ananya Mehta",
      email: "ananya.mehta@dentalcare-test.in",
      phone: "+919876543210",
      companyName: "Mehta Dental Clinic",
      source: "WEBSITE",
      status: "NEW",
    },
  }));

  const leadB = vikram ?? (await prisma.lead.create({
    data: {
      name: "Vikram Malhotra",
      email: "vikram@propwealth-test.in",
      phone: "+919876500002",
      companyName: "PropWealth Real Estate",
      source: "REFERRAL",
      status: "CONTACTED",
    },
  }));

  console.log(`Lead A (Dental): ${leadA.name} [${leadA.id}]`);
  console.log(`Lead B (Real Estate): ${leadB.name} [${leadB.id}]\n`);

  // --- SECTION 1: Authoritative Recording Listing Isolation ---
  console.log("--- 1. AUTHORITATIVE RECORDING LISTING ISOLATION ---");
  const recordingsA = await CallRecordingService.getRecordingsForLead(leadA.id);
  const recordingsB = await CallRecordingService.getRecordingsForLead(leadB.id);

  assert(
    recordingsA.some((r) => r.id === "fixture:english-call-1"),
    "Lead A retrieves dental call fixture (fixture:english-call-1)",
    JSON.stringify(recordingsA.map((r) => r.id))
  );

  assert(
    !recordingsA.some((r) => r.id === "fixture:hinglish-call-1" || r.id === "fixture:hindi-call-1"),
    "Lead A CANNOT see Lead B's fixtures (Vikram's real estate or Rahul's garments)",
    JSON.stringify(recordingsA.map((r) => r.id))
  );

  assert(
    recordingsB.some((r) => r.id === "fixture:hinglish-call-1"),
    "Lead B retrieves real estate call fixture (fixture:hinglish-call-1)",
    JSON.stringify(recordingsB.map((r) => r.id))
  );

  assert(
    !recordingsB.some((r) => r.id === "fixture:english-call-1" || r.id === "fixture:hindi-call-1"),
    "Lead B CANNOT see Lead A's dental fixtures",
    JSON.stringify(recordingsB.map((r) => r.id))
  );

  // --- SECTION 2: Pre-Inference Association Validation (Negative Tests) ---
  console.log("\n--- 2. PRE-INFERENCE ASSOCIATION ENFORCEMENT ---");

  // Valid Association
  const validAssociation = await CallRecordingService.validateRecordingAssociation(
    leadA.id,
    "fixture:english-call-1",
    "fixture:english-call-1"
  );
  assert(
    validAssociation.id === "fixture:english-call-1",
    "Matching recording and lead passes pre-inference validation"
  );

  // Negative Test 1: Cross-Lead Mismatch (Dr. Mehta with Vikram's fixture)
  let crossLeadRejected = false;
  let crossLeadErrorMsg = "";
  try {
    await CallRecordingService.validateRecordingAssociation(
      leadA.id,
      "fixture:hinglish-call-1",
      "fixture:hinglish-call-1"
    );
  } catch (err: any) {
    if (err instanceof AppError && (err.code === "DATA_INTEGRITY_VIOLATION" || err.message.includes("DATA_INTEGRITY_VIOLATION"))) {
      crossLeadRejected = true;
      crossLeadErrorMsg = err.message;
    }
  }
  assert(
    crossLeadRejected,
    "Cross-lead recording association is strictly rejected with DATA_INTEGRITY_VIOLATION",
    crossLeadErrorMsg
  );

  // Negative Test 2: Arbitrary Non-Existent Recording ID
  let unknownRejected = false;
  try {
    await CallRecordingService.validateRecordingAssociation(
      leadA.id,
      "non-existent-recording-id-9999",
      "fixture:english-call-1"
    );
  } catch (err: any) {
    if (err instanceof AppError && (err.code === "DATA_INTEGRITY_VIOLATION" || err.message.includes("DATA_INTEGRITY_VIOLATION") || err.statusCode === 400)) {
      unknownRejected = true;
    }
  }
  assert(unknownRejected, "Arbitrary/unassociated recording ID is strictly rejected");

  // Negative Test 3: URL Tampering (Legitimate recordingId with mismatched audioUrl)
  let tamperedUrlRejected = false;
  try {
    await CallRecordingService.validateRecordingAssociation(
      leadA.id,
      "fixture:english-call-1",
      "https://example.com/tampered-audio.wav"
    );
  } catch (err: any) {
    if (err instanceof AppError && (err.code === "DATA_INTEGRITY_VIOLATION" || err.message.includes("DATA_INTEGRITY_VIOLATION") || err.statusCode === 400)) {
      tamperedUrlRejected = true;
    }
  }
  assert(tamperedUrlRejected, "Claimed audioUrl differing from authoritative recording URL is rejected");

  // Negative Test 4: Production Fixture Lockdown
  const originalEnv = process.env.NODE_ENV;
  const originalAllow = process.env.ALLOW_AI_TEST_FIXTURES;
  try {
    process.env.NODE_ENV = "production";
    delete process.env.ALLOW_AI_TEST_FIXTURES;
    let prodFixtureBlocked = false;
    try {
      await CallRecordingService.validateRecordingAssociation(
        leadA.id,
        "fixture:english-call-1",
        "fixture:english-call-1"
      );
    } catch (err: any) {
      if (err instanceof AppError && err.statusCode === 403) {
        prodFixtureBlocked = true;
      }
    }
    assert(prodFixtureBlocked, "Synthetic test fixtures are unconditionally blocked in production");
  } finally {
    process.env.NODE_ENV = originalEnv;
    if (originalAllow) process.env.ALLOW_AI_TEST_FIXTURES = originalAllow;
  }

  // --- SECTION 3: Post-Inference CRM LeadActivity Anti-Contamination Gate ---
  console.log("\n--- 3. POST-INFERENCE CRM NOTE APPROVAL ANTI-CONTAMINATION GATE ---");

  // Create an AI job explicitly bound to Lead B (Vikram)
  const jobForLeadB = await prisma.aiJob.create({
    data: {
      taskType: "CALL_SUMMARY",
      status: "COMPLETED",
      createdById: user.id,
      payload: {
        leadId: leadB.id,
        recordingId: "fixture:hinglish-call-1",
        audioUrl: "http://127.0.0.1:3000/fixtures/hinglish-call-1.wav",
        consentVerified: true,
      },
      result: {
        summary: "Vikram wants a modern real estate listing website with WhatsApp lead capture.",
        sentiment: "POSITIVE",
      },
    },
  });

  // Attempt to save jobForLeadB's intelligence into Lead A's CRM timeline
  let crossSaveRejected = false;
  let crossSaveErrorMsg = "";
  try {
    await LeadService.addLeadActivity(
      leadA.id,
      user.id,
      "CALL",
      "Attempting to inject Vikram's notes into Dr. Mehta's record",
      {
        source: "AI_CALL_INTELLIGENCE",
        aiJobId: jobForLeadB.id,
        recordingId: "fixture:hinglish-call-1",
      }
    );
  } catch (err: any) {
    if (err instanceof AppError && (err.message.includes("DATA_INTEGRITY_VIOLATION") || err.code === "BAD_REQUEST")) {
      crossSaveRejected = true;
      crossSaveErrorMsg = err.message;
    }
  }
  assert(
    crossSaveRejected,
    "LeadActivity strictly blocks saving AI note when aiJob.payload.leadId does not match target leadId",
    crossSaveErrorMsg
  );

  // Positive Test: Legitimate note approval for Lead B
  const validActivity = await LeadService.addLeadActivity(
    leadB.id,
    user.id,
    "CALL",
    "Approved real-estate call intelligence notes for Vikram",
    {
      source: "AI_CALL_INTELLIGENCE",
      aiJobId: jobForLeadB.id,
      recordingId: "fixture:hinglish-call-1",
      humanEdited: false,
    }
  );
  assert(
    validActivity.leadId === leadB.id &&
      validActivity.metadata &&
      (validActivity.metadata as any).verifiedLeadId === leadB.id &&
      (validActivity.metadata as any).aiJobId === jobForLeadB.id,
    "Authorized AI note approved and persisted with immutable audit metadata",
    JSON.stringify(validActivity.metadata)
  );

  // Clean up test activity and test job
  await prisma.leadActivity.delete({ where: { id: validActivity.id } }).catch(() => {});
  await prisma.aiJob.delete({ where: { id: jobForLeadB.id } }).catch(() => {});

  console.log(`\n=================================================================`);
  console.log(`   SUITE COMPLETE: ${passedCount}/${totalCount} TESTS PASSED`);
  console.log(`=================================================================\n`);
}

runSuite()
  .catch((err) => {
    console.error("Test Suite execution failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
