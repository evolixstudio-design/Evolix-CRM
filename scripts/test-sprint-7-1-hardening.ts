import { prisma } from "../lib/db/prisma";
import { AiService } from "../lib/services/ai.service";
import { verifyWorkerAuth } from "../lib/auth/worker-auth";
import { OllamaClient } from "../tools/evolix-ai-worker/src/ollama";
import { processLeadSummaryTask } from "../tools/evolix-ai-worker/src/tasks/lead-summary";
import { leadSummaryResultSchema } from "../lib/validation/ai";
import { AiJobStatus, AiTaskType } from "@prisma/client";

async function runHardeningTests() {
  console.log("=================================================================");
  console.log("   EVOLIX OS — SPRINT 7.1: INTEGRATION VERIFICATION & HARDENING   ");
  console.log("=================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName}`);
      if (detail) console.error(`         Detail: ${detail}`);
      failed++;
    }
  }

  // 1. Setup synthetic test users: Founder vs Intern
  console.log("[Setup: Creating Synthetic Test Personas]");
  const founderUser = await prisma.user.upsert({
    where: { email: "founder_sprint7_1@evolix-test.local" },
    update: {},
    create: {
      name: "Taikhum Founder Test",
      email: "founder_sprint7_1@evolix-test.local",
      role: "CO_FOUNDER",
      isActive: true,
    },
  });

  const internUserA = await prisma.user.upsert({
    where: { email: "intern_a_sprint7_1@evolix-test.local" },
    update: {},
    create: {
      name: "Intern Persona A",
      email: "intern_a_sprint7_1@evolix-test.local",
      role: "INTERN",
      isActive: true,
    },
  });

  const internUserB = await prisma.user.upsert({
    where: { email: "intern_b_sprint7_1@evolix-test.local" },
    update: {},
    create: {
      name: "Intern Persona B",
      email: "intern_b_sprint7_1@evolix-test.local",
      role: "INTERN",
      isActive: true,
    },
  });

  // Setup synthetic lead assigned exclusively to Intern A
  const leadA = await prisma.lead.create({
    data: {
      name: "Synthetic Client A",
      companyName: "Staging Test Corp",
      email: "client_a@staging-test.local",
      phone: "+919999988888",
      service: "Cloud AI Infrastructure Audit",
      source: "WEBSITE",
      status: "QUALIFIED",
      priority: "HIGH",
      estimatedValue: 75000,
      notes: "Client requires local Ollama integration for confidential HR records. Stated budget ₹75,000.",
      assignedToId: internUserA.id,
    },
  });

  console.log(`  Synthetic lead created: ${leadA.id} (Assigned to: ${internUserA.name})\n`);

  try {
    // -------------------------------------------------------------
    // PHASE 2: SECURITY & AUTHENTICATION VERIFICATION
    // -------------------------------------------------------------
    console.log("[Phase 2: Security & Authentication Verification]");

    // Test 2.1: Missing Authorization Header
    let missingAuthFailed = false;
    try {
      const mockReq = new Request("http://localhost:3000/api/ai/worker/claim", {
        method: "POST",
      });
      verifyWorkerAuth(mockReq);
    } catch (err: any) {
      if (err.statusCode === 401) missingAuthFailed = true;
    }
    assert(missingAuthFailed, "Worker endpoint rejects requests missing Authorization header (401)");

    // Test 2.2: Malformed Authorization Header (not Bearer)
    let malformedAuthFailed = false;
    try {
      const mockReq = new Request("http://localhost:3000/api/ai/worker/claim", {
        method: "POST",
        headers: { Authorization: "Basic invalid_credentials" },
      });
      verifyWorkerAuth(mockReq);
    } catch (err: any) {
      if (err.statusCode === 401) malformedAuthFailed = true;
    }
    assert(malformedAuthFailed, "Worker endpoint rejects non-Bearer Authorization formats (401)");

    // Test 2.3: Invalid Bearer Secret
    let badSecretFailed = false;
    try {
      const mockReq = new Request("http://localhost:3000/api/ai/worker/claim", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret-token-xyz" },
      });
      verifyWorkerAuth(mockReq);
    } catch (err: any) {
      if (err.statusCode === 401) badSecretFailed = true;
    }
    assert(badSecretFailed, "Worker endpoint rejects invalid bearer tokens via timing-safe SHA-256 (401)");

    // Test 2.4: Valid Bearer Secret
    const validSecret = process.env.AI_WORKER_SECRET || "evolix-local-ai-worker-dev-secret-key-2026";
    let validSecretPassed = false;
    try {
      const mockReq = new Request("http://localhost:3000/api/ai/worker/claim", {
        method: "POST",
        headers: { Authorization: `Bearer ${validSecret}` },
      });
      const auth = verifyWorkerAuth(mockReq);
      if (auth.authenticated) validSecretPassed = true;
    } catch {}
    assert(validSecretPassed, "Worker endpoint accepts valid bearer secret (200 OK)");

    // Test 2.5: Cross-User RBAC Boundary (Intern B cannot view Intern A's Job)
    const testJob = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: { leadId: leadA.id },
      },
      internUserA.id
    );

    let internAccessDenied = false;
    try {
      // Intern B attempts to access Intern A's job
      await AiService.getJobById(testJob.id, {
        id: internUserB.id,
        email: internUserB.email,
        name: internUserB.name,
        role: "INTERN",
        isActive: true,
      });
    } catch (err: any) {
      if (err.statusCode === 403) internAccessDenied = true;
    }
    assert(internAccessDenied, "Intern B is blocked from inspecting Intern A's AI job (403 Forbidden)");

    // Test 2.6: Founder Full Access (Founder CAN view any job)
    let founderAccessAllowed = false;
    try {
      const jobView = await AiService.getJobById(testJob.id, {
        id: founderUser.id,
        email: founderUser.email,
        name: founderUser.name,
        role: "CO_FOUNDER",
        isActive: true,
      });
      if (jobView.id === testJob.id) founderAccessAllowed = true;
    } catch {}
    assert(founderAccessAllowed, "Co-Founder has administrative oversight across all jobs");

    // Clean up testJob
    await prisma.aiJob.delete({ where: { id: testJob.id } });

    // -------------------------------------------------------------
    // PHASE 3: END-TO-END REMOTE WORKFLOW & OFFLINE RESILIENCE
    // -------------------------------------------------------------
    console.log("\n[Phase 3: End-to-End Workflow & Offline Worker Resilience]");

    // Scenario 3.1: Remote Submission while Worker is Offline
    // An authorized partner enqueues a job while the laptop worker is NOT running
    const offlineJob = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: {
          leadId: leadA.id,
          leadDetails: {
            name: leadA.name,
            companyName: leadA.companyName,
            service: leadA.service,
            status: leadA.status,
            priority: leadA.priority,
            estimatedValue: leadA.estimatedValue,
            notes: leadA.notes,
            recentActivities: [],
          },
        },
      },
      founderUser.id
    );

    // Verify it rests in QUEUED state without timeout
    const queuedJobState = await prisma.aiJob.findUnique({ where: { id: offlineJob.id } });
    assert(queuedJobState?.status === AiJobStatus.QUEUED, "Job enqueued while worker is offline rests safely as QUEUED");

    // Scenario 3.2: Worker reconnects and claims job
    const workerClaim = await AiService.claimPendingJob({
      workerId: "founder-laptop-verification-node",
      leaseSeconds: 60,
    });
    assert(workerClaim !== null && workerClaim.id === offlineJob.id, "Reconnected worker successfully claims queued job");
    assert(!!workerClaim?.leaseToken, "Claim assigned an exclusive, unpredictable fencing token");

    // Scenario 3.3: Real Hardware Inference on Local Ollama Engine
    console.log("\n  -> Executing real inference via local Ollama (qwen3.5:4b)...");
    const ollama = new OllamaClient();
    const startTime = Date.now();
    const inference = await processLeadSummaryTask(workerClaim!.payload, ollama);
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    assert(inference.success && !!inference.result, `Local Ollama inference succeeded in ${duration}s`, inference.error);

    // Scenario 3.4: Output Schema Conformance & Anti-Hallucination
    const validation = leadSummaryResultSchema.safeParse(inference.result);
    assert(validation.success, "Inference output adheres strictly to leadSummaryResultSchema");
    const budgetMatches = !!validation.data?.budget && validation.data.budget.includes("75");
    assert(budgetMatches, `Budget extracted accurately as '${validation.data?.budget}' without hallucination`);

    // Scenario 3.5: Submit Completed Result with Valid Lease Token
    const completedResult = await AiService.completeJob({
      jobId: workerClaim!.id,
      leaseToken: workerClaim!.leaseToken,
      result: validation.data,
    });
    assert(completedResult.status === AiJobStatus.COMPLETED, "Worker submits result and transitions job to COMPLETED");

    // Scenario 3.6: Idempotent Completion Retry
    const idempotentResult = await AiService.completeJob({
      jobId: workerClaim!.id,
      leaseToken: workerClaim!.leaseToken,
      result: validation.data,
    });
    assert(idempotentResult.status === AiJobStatus.COMPLETED, "Idempotent re-submission succeeds without error or duplicate execution");

    // Clean up offlineJob
    await prisma.aiJob.delete({ where: { id: offlineJob.id } });

    // -------------------------------------------------------------
    // PHASE 4: EDGE CASES, STALE LEASES & TIMEOUTS
    // -------------------------------------------------------------
    console.log("\n[Phase 4: Concurrency Fencing, Stale Leases & Recovery]");

    // Scenario 4.1: Simulated Worker Crash / Stale Lease Fencing
    const crashTestJob = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: { testCrash: true },
      },
      founderUser.id
    );

    // Worker 1 claims job
    const claim1 = await AiService.claimPendingJob({
      workerId: "worker-1-crashed",
      leaseSeconds: 30,
    });

    // Artificially expire lease in DB to simulate worker 1 freezing / sleeping
    await prisma.aiJob.update({
      where: { id: crashTestJob.id },
      data: { leaseExpiresAt: new Date(Date.now() - 5000) },
    });

    // Worker 2 comes online and claims the orphaned job
    const claim2 = await AiService.claimPendingJob({
      workerId: "worker-2-standby",
      leaseSeconds: 60,
    });

    assert(claim2 !== null && claim2.id === crashTestJob.id, "Standby worker successfully recovers orphaned job after lease expiry");
    assert(claim2?.leaseToken !== claim1?.leaseToken, "Worker 2 received a fresh fencing token");

    // Worker 1 wakes up and attempts to submit late result using old token -> MUST BE REJECTED
    let staleWorkerRejected = false;
    try {
      await AiService.completeJob({
        jobId: crashTestJob.id,
        leaseToken: claim1!.leaseToken,
        result: { summary: "Stale submission from crashed worker" },
      });
    } catch (err: any) {
      if (err.statusCode === 409) staleWorkerRejected = true;
    }
    assert(staleWorkerRejected, "Late submission by stale worker rejected with fencing token mismatch (409 Conflict)");

    // Worker 2 completes job successfully
    await AiService.completeJob({
      jobId: crashTestJob.id,
      leaseToken: claim2!.leaseToken,
      result: { summary: "Legitimate recovery by Worker 2" },
    });

    // Clean up crashTestJob
    await prisma.aiJob.delete({ where: { id: crashTestJob.id } });

    // Scenario 4.2: Retryable Failure Backoff Schedule
    const retryTestJob = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: { testRetry: true },
      },
      founderUser.id
    );

    const retryClaim = await AiService.claimPendingJob({ workerId: "worker-test" });
    const failedAttempt = await AiService.failJob({
      jobId: retryTestJob.id,
      leaseToken: retryClaim!.leaseToken,
      errorMessage: "Ollama inference timeout after 120s",
      retryable: true,
    });

    assert(failedAttempt.status === AiJobStatus.QUEUED, "Failed job scheduled for retry returns to QUEUED status");
    assert(failedAttempt.attempts === 1, "Attempt count recorded as 1");
    assert(failedAttempt.availableAt.getTime() > Date.now(), "availableAt scheduled with exponential delay in the future");

    // Clean up retryTestJob
    await prisma.aiJob.delete({ where: { id: retryTestJob.id } });

  } finally {
    // Teardown synthetic data
    console.log("\n[Teardown: Cleaning Up Synthetic Personas]");
    await prisma.lead.delete({ where: { id: leadA.id } });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [
            "founder_sprint7_1@evolix-test.local",
            "intern_a_sprint7_1@evolix-test.local",
            "intern_b_sprint7_1@evolix-test.local",
          ],
        },
      },
    });
    console.log("  Synthetic test data successfully cleaned up.");
  }

  console.log("\n=================================================================");
  console.log(`HARDENING AUDIT RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("=================================================================");

  if (failed > 0) process.exit(1);
}

runHardeningTests()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error("Hardening test crashed:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
