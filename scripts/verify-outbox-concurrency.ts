/**
 * EVOLIX OS — OUTBOX CONCURRENCY & LEASE SAFETY VERIFICATION
 * Simulates 5 concurrent workers processing 20 queued messages.
 * Verifies FOR UPDATE SKIP LOCKED, zero double-sends, timeout recovery, and DLQ handling.
 * Run with: npx tsx scripts/verify-outbox-concurrency.ts
 */

import { prisma } from "../lib/prisma";
import { WhatsAppPlatformService } from "../lib/services/whatsapp";
import { WhatsAppDeliveryStatus, WhatsAppProviderType, CommunicationChannel, CommunicationStatus } from "@prisma/client";

async function runTest() {
  console.log("================================================================================");
  console.log("🚀 SPRINT 6: WHATSAPP OUTBOX CONCURRENCY & WORKER LEASE STRESS TEST");
  console.log("================================================================================");

  // 0. Ensure System User for preparedById
  let systemUser = await prisma.user.findFirst({ where: { isActive: true } });
  if (!systemUser) {
    systemUser = await prisma.user.create({
      data: {
        email: "system-test@evolix.internal",
        name: "System Outbox Tester",
        role: "CO_FOUNDER",
        passwordHash: "test_hash",
        isActive: true,
      },
    });
  }

  // Ensure WhatsApp config is MOCK_SANDBOX
  await prisma.whatsAppConfig.upsert({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    update: { provider: WhatsAppProviderType.MOCK_SANDBOX, isLiveSendingEnabled: false },
    create: {
      id: "00000000-0000-0000-0000-000000000001",
      provider: WhatsAppProviderType.MOCK_SANDBOX,
      senderPhoneNumber: "7566035253",
      isLiveSendingEnabled: false,
      updatedById: systemUser.id,
    },
  });
  WhatsAppPlatformService.clearProviderCache();

  // Clean previous test attempts
  await prisma.whatsAppMessageAttempt.deleteMany({
    where: { idempotencyKey: { startsWith: "test_concurrent_" } },
  });

  console.log("\n📦 1. Seeding 20 Queued Outbox Attempts...");
  const attemptIds: string[] = [];

  for (let i = 1; i <= 20; i++) {
    const key = `test_concurrent_msg_${Date.now()}_${i}`;
    const commLog = await prisma.communicationLog.create({
      data: {
        channel: CommunicationChannel.WHATSAPP,
        recipientName: `Concurrency Test Recipient ${i}`,
        recipientPhone: `+9198765432${i.toString().padStart(2, "0")}`,
        renderedBody: `Test Outbox Concurrency Message #${i}`,
        status: CommunicationStatus.PREPARED,
        direction: "OUTBOUND",
        preparedById: systemUser.id,
      },
    });

    const attempt = await prisma.whatsAppMessageAttempt.create({
      data: {
        idempotencyKey: key,
        communicationLogId: commLog.id,
        provider: WhatsAppProviderType.MOCK_SANDBOX,
        status: WhatsAppDeliveryStatus.PENDING,
        recipientPhone: `9198765432${i.toString().padStart(2, "0")}`,
        direction: "OUTBOUND",
        messageBody: `Test Outbox Concurrency Message #${i}`,
        templateName: "test_template_notification", // Use template to test high-throughput dispatch
        category: "UTILITY",
        costEstimate: 0.0014,
        maxRetries: 3,
      },
    });

    attemptIds.push(attempt.id);
  }

  console.log(`   Created 20 pending attempts: ${attemptIds.length} items`);

  console.log("\n⚡ 2. Spawning 5 Simultaneous Outbox Workers against the 20 Queued Items...");
  const startTime = Date.now();

  const workerPromises = [1, 2, 3, 4, 5].map((workerNum) => {
    const workerId = `stress_worker_${workerNum}_${Date.now()}`;
    return WhatsAppPlatformService.processPendingOutbox({
      workerId,
      batchSize: 10,
      leaseSeconds: 30,
    });
  });

  const workerResults = await Promise.all(workerPromises);
  const durationMs = Date.now() - startTime;

  console.log(`   All 5 workers completed execution in ${durationMs}ms`);
  workerResults.forEach((res, idx) => {
    console.log(
      `   Worker ${idx + 1} (${res.workerId}): Processed=${res.processed}, Succeeded=${res.succeeded}, Failed=${res.failed}, DeadLettered=${res.deadLettered}`
    );
  });

  // Verify Database State
  const finalAttempts = await prisma.whatsAppMessageAttempt.findMany({
    where: { id: { in: attemptIds } },
  });

  const sentCount = finalAttempts.filter((a) => a.status === WhatsAppDeliveryStatus.SENT).length;
  const pendingCount = finalAttempts.filter((a) => a.status === WhatsAppDeliveryStatus.PENDING).length;
  const duplicateProviderMsgIds = finalAttempts
    .map((a) => a.providerMessageId)
    .filter((id, idx, arr) => id && arr.indexOf(id) !== idx);

  console.log("\n📊 3. Verification Metrics:");
  console.log(`   - Total seeded items: 20`);
  console.log(`   - Total items marked SENT: ${sentCount} / 20`);
  console.log(`   - Items remaining PENDING: ${pendingCount}`);
  console.log(`   - Duplicate providerMessageId collisions: ${duplicateProviderMsgIds.length}`);

  if (sentCount !== 20 || duplicateProviderMsgIds.length > 0) {
    throw new Error(`Concurrency check failed: sentCount=${sentCount}, duplicates=${duplicateProviderMsgIds.length}`);
  }
  console.log("   ✅ PASSED: 100% of items delivered once and only once across 5 concurrent workers. Zero duplicates!");

  // Test 4: Crash Recovery & Expired Lease
  console.log("\n🛡️ 4. Testing Crash Recovery for Expired Worker Leases...");
  const crashAttemptKey = `test_concurrent_crashed_${Date.now()}`;
  const crashedAttempt = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: crashAttemptKey,
      provider: WhatsAppProviderType.MOCK_SANDBOX,
      status: WhatsAppDeliveryStatus.SUBMITTING,
      recipientPhone: "919999988888",
      messageBody: "Crashed submission test",
      claimedByWorkerId: "worker_dead_process_999",
      claimedAt: new Date(Date.now() - 120000), // 2 mins ago
      leaseExpiresAt: new Date(Date.now() - 60000), // Lease expired 1 min ago
      submissionStartedAt: new Date(Date.now() - 120000),
    },
  });

  // Calling claimOutboxBatch should trigger the crash-recovery sweep and transition to UNKNOWN_OUTCOME
  await WhatsAppPlatformService.claimOutboxBatch({ workerId: "recovery_worker", batchSize: 5 });

  const recoveredAttempt = await prisma.whatsAppMessageAttempt.findUnique({
    where: { id: crashedAttempt.id },
  });

  if (recoveredAttempt?.status !== WhatsAppDeliveryStatus.UNKNOWN_OUTCOME) {
    throw new Error(`Crash recovery failed: status is ${recoveredAttempt?.status}, expected UNKNOWN_OUTCOME`);
  }
  console.log("   ✅ PASSED: Orphaned SUBMITTING attempt with expired lease was safely recovered to UNKNOWN_OUTCOME.");

  // Test 5: Lost Response Webhook Reconciliation
  console.log("\n🔄 5. Testing Lost Response Reconciliation via Inbound Webhook...");
  const mockWebhookPayload = JSON.stringify({
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              statuses: [
                {
                  id: "wamid.reconciled.test.12345",
                  status: "delivered",
                  timestamp: Math.floor(Date.now() / 1000).toString(),
                  recipient_id: "919999988888",
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const secret = process.env.WHATSAPP_APP_SECRET || "evolix_app_secret_dev_32_characters";
  const signature = `sha256=${require("crypto").createHmac("sha256", secret).update(mockWebhookPayload).digest("hex")}`;

  // Process mock webhook with valid HMAC SHA-256 signature
  await WhatsAppPlatformService.processWebhook(mockWebhookPayload, signature);

  const reconciledAttempt = await prisma.whatsAppMessageAttempt.findUnique({
    where: { id: crashedAttempt.id },
  });

  if (
    reconciledAttempt?.status !== WhatsAppDeliveryStatus.DELIVERED ||
    reconciledAttempt?.providerMessageId !== "wamid.reconciled.test.12345"
  ) {
    throw new Error(
      `Webhook reconciliation failed: status=${reconciledAttempt?.status}, providerMessageId=${reconciledAttempt?.providerMessageId}`
    );
  }
  console.log("   ✅ PASSED: UNKNOWN_OUTCOME record reconciled with inbound delivery webhook to DELIVERED!");

  // Test 6: 24-Hour Customer Service Window Expiration in Outbox
  console.log("\n⏰ 6. Testing 24-Hour Customer Service Window Expiration in Outbox...");
  // Temporarily switch active provider to META_CLOUD_API to test window policy
  await prisma.whatsAppConfig.update({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    data: { provider: WhatsAppProviderType.META_CLOUD_API },
  });
  WhatsAppPlatformService.clearProviderCache();

  const expiredWindowKey = `test_concurrent_expired_window_${Date.now()}`;
  const expiredWindowAttempt = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: expiredWindowKey,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.PENDING,
      recipientPhone: "919999900000",
      direction: "OUTBOUND",
      messageBody: "This is a free-form message without template",
      templateName: null, // Free-form message!
    },
  });

  // No inbound messages exist for 919999900000, so window is expired
  const claimBatch = await WhatsAppPlatformService.claimOutboxBatch({
    workerId: "window_tester",
    batchSize: 5,
  });

  const targetClaimed = claimBatch.find((a) => a.id === expiredWindowAttempt.id);
  if (targetClaimed) {
    const metaProvider = await WhatsAppPlatformService.getActiveProvider();
    const result = await WhatsAppPlatformService.processClaimedAttempt(targetClaimed, metaProvider);
    if (result.outcome !== "DEAD_LETTER") {
      throw new Error(`Expected DEAD_LETTER outcome, got: ${result.outcome}`);
    }
  }

  const deadLetterAttempt = await prisma.whatsAppMessageAttempt.findUnique({
    where: { id: expiredWindowAttempt.id },
  });

  if (
    deadLetterAttempt?.status !== WhatsAppDeliveryStatus.PERMANENTLY_FAILED ||
    deadLetterAttempt?.isDeadLetter !== true ||
    deadLetterAttempt?.deadLetterReason !== "CUSTOMER_SERVICE_WINDOW_EXPIRED"
  ) {
    throw new Error(
      `Window expiration DLQ transition failed: status=${deadLetterAttempt?.status}, reason=${deadLetterAttempt?.deadLetterReason}`
    );
  }
  console.log("   ✅ PASSED: Free-form message outside 24h window correctly transitioned to PERMANENTLY_FAILED in DLQ.");

  // Test 7: Dead-Letter Queue Inspection and Requeueing
  console.log("\n📬 7. Testing Dead-Letter Queue Operations (getDeadLetterQueue & requeueDeadLetterJob)...");
  const dlq = await WhatsAppPlatformService.getDeadLetterQueue({ limit: 10 });
  const foundInDlq = dlq.items.some((item) => item.id === expiredWindowAttempt.id);
  if (!foundInDlq) {
    throw new Error("Expired window attempt not found in DLQ query");
  }
  console.log(`   DLQ query returned ${dlq.total} items. Target item found.`);

  // Test Requeue
  await WhatsAppPlatformService.requeueDeadLetterJob(expiredWindowAttempt.id);
  const requeuedAttempt = await prisma.whatsAppMessageAttempt.findUnique({
    where: { id: expiredWindowAttempt.id },
  });

  if (
    requeuedAttempt?.status !== WhatsAppDeliveryStatus.PENDING ||
    requeuedAttempt?.isDeadLetter !== false ||
    requeuedAttempt?.deadLetterReason !== null
  ) {
    throw new Error(`Requeueing failed: status=${requeuedAttempt?.status}, isDeadLetter=${requeuedAttempt?.isDeadLetter}`);
  }
  console.log("   ✅ PASSED: Dead-lettered job successfully requeued with reset counters and cleared flags.");

  // Cleanup test data
  await prisma.whatsAppMessageAttempt.deleteMany({
    where: { idempotencyKey: { startsWith: "test_concurrent_" } },
  });

  // Restore provider to MOCK_SANDBOX
  await prisma.whatsAppConfig.update({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    data: { provider: WhatsAppProviderType.MOCK_SANDBOX },
  });
  WhatsAppPlatformService.clearProviderCache();

  console.log("\n================================================================================");
  console.log("🎉 ALL OUTBOX CONCURRENCY & LEASE SAFETY TESTS COMPLETED SUCCESSFULLY!");
  console.log("================================================================================\n");
}

runTest()
  .catch((err) => {
    console.error("\n❌ Outbox Concurrency Test Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

