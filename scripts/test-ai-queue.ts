import { prisma } from "../lib/db/prisma";
import { requireIsolatedTestDatabase } from "./require-isolated-test-database";
import { AiService } from "../lib/services/ai.service";
import { AiJobStatus, AiTaskType } from "@prisma/client";

async function runQueueConcurrencyTests() {
  await requireIsolatedTestDatabase(prisma);
  console.log("=== SPRINT 7: AI JOB QUEUE & CONCURRENCY VERIFICATION ===");
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName}`);
      failed++;
    }
  }

  // 1. Get or create a synthetic test user
  let testUser = await prisma.user.findFirst({ where: { role: "CO_FOUNDER" } });
  if (!testUser) {
    testUser = await prisma.user.create({
      data: {
        name: "Sprint 7 Test Founder",
        email: `test_founder_${Date.now()}@example.invalid`,
        role: "CO_FOUNDER",
        isActive: true,
      },
    });
  }

  const testIdempotencyKey = `test_key_${Date.now()}_${Math.random()}`;

  try {
    // TEST 1: Job Creation
    console.log("\n[Test Suite 1: Job Creation & Idempotency]");
    const job1 = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: { leadId: "00000000-0000-0000-0000-000000000001", test: true },
        idempotencyKey: testIdempotencyKey,
      },
      testUser.id
    );

    assert(job1.status === AiJobStatus.QUEUED, "Job starts in QUEUED state");
    assert(job1.attempts === 0, "Job initial attempts is 0");

    // Idempotent creation
    const job1Duplicate = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: { leadId: "00000000-0000-0000-0000-000000000001", test: true },
        idempotencyKey: testIdempotencyKey,
      },
      testUser.id
    );
    assert(job1Duplicate.id === job1.id, "Idempotent creation returns existing job instance");

    // TEST 2: Atomic Claiming & Concurrency Protection
    console.log("\n[Test Suite 2: Atomic Claiming & Concurrency]");
    const claimA = await AiService.claimPendingJob({
      workerId: "worker-A-laptop",
      leaseSeconds: 30,
    });

    assert(claimA !== null && claimA.id === job1.id, "Worker A successfully claimed job");
    assert(!!claimA?.leaseToken, "Worker A received a unique lease fencing token");
    assert(claimA?.attempts === 1, "Attempt counter incremented to 1 upon claim");

    // Worker B tries to claim at the same time
    const claimB = await AiService.claimPendingJob({
      workerId: "worker-B-laptop",
      leaseSeconds: 30,
    });
    assert(claimB === null, "Worker B is blocked: concurrent worker cannot claim the same job (FOR UPDATE SKIP LOCKED)");

    // TEST 3: Heartbeat & Lease Fencing Token Protection
    console.log("\n[Test Suite 3: Heartbeat & Fencing Token]");
    const fakeToken = "11111111-2222-3333-4444-555555555555";

    let heartbeatFakeFailed = false;
    try {
      await AiService.renewLease({
        jobId: job1.id,
        leaseToken: fakeToken,
        leaseSeconds: 60,
      });
    } catch {
      heartbeatFakeFailed = true;
    }
    assert(heartbeatFakeFailed, "Heartbeat with invalid lease token is rejected");

    const validHeartbeat = await AiService.renewLease({
      jobId: job1.id,
      leaseToken: claimA!.leaseToken,
      leaseSeconds: 60,
    });
    assert(!!validHeartbeat?.leaseExpiresAt, "Heartbeat with valid lease token successfully renewed lease");

    // TEST 4: Stale Worker Fencing on Completion
    console.log("\n[Test Suite 4: Stale Worker Fencing]");
    let fakeCompleteFailed = false;
    try {
      await AiService.completeJob({
        jobId: job1.id,
        leaseToken: fakeToken,
        result: { summary: "Unauthorized result" },
      });
    } catch {
      fakeCompleteFailed = true;
    }
    assert(fakeCompleteFailed, "Stale worker or invalid token cannot complete a claimed job");

    // TEST 5: Lease Expiration & Orphan Recovery
    console.log("\n[Test Suite 5: Lease Expiration Recovery]");
    // Artificially expire Worker A's lease in DB to simulate worker crash
    await prisma.aiJob.update({
      where: { id: job1.id },
      data: { leaseExpiresAt: new Date(Date.now() - 5000) },
    });

    // Now Worker B attempts to claim — should recover and claim the orphaned job
    const recoveredClaimB = await AiService.claimPendingJob({
      workerId: "worker-B-laptop",
      leaseSeconds: 45,
    });
    assert(recoveredClaimB !== null && recoveredClaimB.id === job1.id, "Orphaned job with expired lease recovered and claimed by Worker B");
    assert(recoveredClaimB?.leaseToken !== claimA?.leaseToken, "Recovered claim generated new fencing token");
    assert(recoveredClaimB?.attempts === 2, "Attempts incremented to 2 after lease recovery");

    // Worker A tries to complete now after losing lease — should be rejected!
    let workerALateCompleteFailed = false;
    try {
      await AiService.completeJob({
        jobId: job1.id,
        leaseToken: claimA!.leaseToken,
        result: { summary: "Worker A late submission" },
      });
    } catch {
      workerALateCompleteFailed = true;
    }
    assert(workerALateCompleteFailed, "Late submission by expired Worker A rejected: fencing token mismatch");

    // Worker B completes the job successfully
    const completedJob = await AiService.completeJob({
      jobId: job1.id,
      leaseToken: recoveredClaimB!.leaseToken,
      result: { summary: "Valid summary generated by Worker B" },
    });
    assert(completedJob.status === AiJobStatus.COMPLETED, "Worker B successfully completed the job with valid fencing token");

    // TEST 6: Retry Limit & Exponential Backoff
    console.log("\n[Test Suite 6: Failure & Retry Lifecycle]");
    const failJob = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: { testRetry: true },
      },
      testUser.id
    );

    // Claim fail job
    const claimFail = await AiService.claimPendingJob({ workerId: "worker-A" });
    assert(claimFail !== null && claimFail.id === failJob.id, "Fail test job claimed");

    // Report retryable failure
    const retryResult = await AiService.failJob({
      jobId: failJob.id,
      leaseToken: claimFail!.leaseToken,
      errorMessage: "Ollama model timeout simulated",
      retryable: true,
    });

    assert(retryResult.status === AiJobStatus.QUEUED, "Retryable failure sets status back to QUEUED for retry");
    assert(retryResult.attempts === 1, "Attempts recorded accurately");
    assert(retryResult.availableAt.getTime() > Date.now(), "availableAt scheduled in future with exponential backoff");

    // Clean up test jobs
    await prisma.aiJob.deleteMany({
      where: { id: { in: [job1.id, failJob.id] } },
    });
    console.log("\n  Cleaned up synthetic test records from database.");

  } catch (err: any) {
    console.error("Test execution threw exception:", err);
    failed++;
  }

  console.log(`\n=================================================`);
  console.log(`RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log(`=================================================`);

  if (failed > 0) process.exit(1);
}

runQueueConcurrencyTests()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });

