import { prisma } from "../lib/prisma";
import { WhatsAppPlatformService } from "../lib/services/whatsapp/whatsapp.service";
import { WhatsAppDeliveryStatus, WhatsAppProviderType, CommunicationStatus, CommunicationChannel } from "@prisma/client";
import { MetaCloudWhatsAppProvider } from "../lib/services/whatsapp/meta-cloud.provider";
import crypto from "crypto";

async function main() {
  console.log("=== STARTING WEBHOOK RECONCILIATION & RECOVERY DRILL ===");

  const appSecret = process.env.WHATSAPP_APP_SECRET || "staging_test_secret_for_webhook_hmac";
  process.env.WHATSAPP_APP_SECRET = appSecret;
  process.env.WHATSAPP_PROVIDER = "META_CLOUD_API";

  // Create helper to sign webhook payloads
  const signPayload = (body: string) => {
    return "sha256=" + crypto.createHmac("sha256", appSecret).update(body).digest("hex");
  };

  // Find or create a test user
  let user = await prisma.user.findFirst({ where: { isActive: true } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        email: "webhook_test@evolix.local",
        name: "Webhook Tester",
        role: "CO_FOUNDER",
      },
    });
  }

  const testPhone = "919876543210";
  const runId = Date.now();

  console.log(`[SETUP] Initialized test environment with runId: ${runId}`);

  // Helper to create mock Meta Cloud webhook payload
  const buildWebhookPayload = (statuses: any[]) => {
    return JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "WABA_TEST_001",
          changes: [
            {
              value: {
                messaging_product: "whatsapp",
                metadata: { display_phone_number: "917566035253", phone_number_id: "PHONE_TEST_001" },
                statuses,
              },
              field: "messages",
            },
          ],
        },
      ],
    });
  };

  // -------------------------------------------------------------
  // SCENARIO 1: Two distinct messages to the same phone in-flight
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 1: Two In-Flight Messages to Same Recipient ---");
  const attempt1 = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc1_att1_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.SUBMITTING,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Message A",
      submissionStartedAt: new Date(),
    },
  });

  const attempt2 = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc1_att2_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.SUBMITTING,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Message B",
      submissionStartedAt: new Date(),
    },
  });

  const wamid1 = `wamid.sc1.A.${runId}`;
  const wamid2 = `wamid.sc1.B.${runId}`;

  // Webhook for message 1 with biz_opaque_callback_data = attempt1.id
  const payload1 = buildWebhookPayload([
    {
      id: wamid1,
      status: "delivered",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
      biz_opaque_callback_data: attempt1.id,
    },
  ]);

  // Webhook for message 2 with biz_opaque_callback_data = attempt2.id
  const payload2 = buildWebhookPayload([
    {
      id: wamid2,
      status: "delivered",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
      biz_opaque_callback_data: attempt2.id,
    },
  ]);

  await WhatsAppPlatformService.processWebhook(payload1, signPayload(payload1));
  await WhatsAppPlatformService.processWebhook(payload2, signPayload(payload2));

  const rec1 = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attempt1.id } });
  const rec2 = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attempt2.id } });

  if (rec1?.providerMessageId === wamid1 && rec2?.providerMessageId === wamid2 &&
      rec1?.status === WhatsAppDeliveryStatus.DELIVERED && rec2?.status === WhatsAppDeliveryStatus.DELIVERED) {
    console.log("✔ Scenario 1 PASS: Both in-flight messages correlated strictly with zero cross-contamination.");
  } else {
    throw new Error(`Scenario 1 FAIL: Mismatch in attempt correlation: rec1=${rec1?.providerMessageId}, rec2=${rec2?.providerMessageId}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 2: Concurrent Unknown Outcomes
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 2: Concurrent Unknown Outcomes Reconciliation ---");
  const attemptTimeout = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc2_timeout_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.UNKNOWN_OUTCOME,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Message with HTTP timeout",
      lastError: "HTTP request timed out / connection dropped during submission. Outcome unknown.",
      submissionStartedAt: new Date(Date.now() - 30000),
    },
  });

  const wamidTimeout = `wamid.sc2.timeout.${runId}`;
  const payloadTimeout = buildWebhookPayload([
    {
      id: wamidTimeout,
      status: "delivered",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
      biz_opaque_callback_data: attemptTimeout.id,
    },
  ]);

  await WhatsAppPlatformService.processWebhook(payloadTimeout, signPayload(payloadTimeout));

  const recTimeout = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptTimeout.id } });
  if (recTimeout?.status === WhatsAppDeliveryStatus.DELIVERED && recTimeout?.providerMessageId === wamidTimeout) {
    console.log("✔ Scenario 2 PASS: UNKNOWN_OUTCOME resolved cleanly to DELIVERED via webhook opaque callback data.");
  } else {
    throw new Error(`Scenario 2 FAIL: UNKNOWN_OUTCOME not resolved properly. Status=${recTimeout?.status}, providerId=${recTimeout?.providerMessageId}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 3: Reordered Delivery Webhooks (READ before DELIVERED)
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 3: Reordered Delivery Webhooks (READ before DELIVERED) ---");
  const wamidReorder = `wamid.sc3.reorder.${runId}`;
  const attemptReorder = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc3_reorder_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      providerMessageId: wamidReorder,
      status: WhatsAppDeliveryStatus.SENT,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Reordered test message",
    },
  });

  // Step 1: READ event arrives first
  const payloadRead = buildWebhookPayload([
    {
      id: wamidReorder,
      status: "read",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
    },
  ]);
  await WhatsAppPlatformService.processWebhook(payloadRead, signPayload(payloadRead));

  const afterRead = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptReorder.id } });
  if (afterRead?.status !== WhatsAppDeliveryStatus.READ) {
    throw new Error(`Scenario 3 Step 1 FAIL: Expected READ status, got ${afterRead?.status}`);
  }

  // Step 2: Delayed DELIVERED event arrives second
  const payloadDelivered = buildWebhookPayload([
    {
      id: wamidReorder,
      status: "delivered",
      timestamp: Math.floor(Date.now() / 1000) - 5,
      recipient_id: testPhone,
    },
  ]);
  await WhatsAppPlatformService.processWebhook(payloadDelivered, signPayload(payloadDelivered));

  const afterDelayedDelivered = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptReorder.id } });
  if (afterDelayedDelivered?.status === WhatsAppDeliveryStatus.READ) {
    console.log("✔ Scenario 3 PASS: Delayed DELIVERED event did NOT downgrade READ status (Forward-only state progression verified).");
  } else {
    throw new Error(`Scenario 3 FAIL: Status was downgraded from READ to ${afterDelayedDelivered?.status}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 4: Duplicate Webhook Deliveries (Deduplication)
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 4: Duplicate Webhook Deduplication ---");
  const wamidDup = `wamid.sc4.dup.${runId}`;
  const attemptDup = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc4_dup_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      providerMessageId: wamidDup,
      status: WhatsAppDeliveryStatus.SENT,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Duplicate webhook test",
    },
  });

  const dupTimestamp = Math.floor(Date.now() / 1000);
  const payloadDup = buildWebhookPayload([
    {
      id: wamidDup,
      status: "delivered",
      timestamp: dupTimestamp,
      recipient_id: testPhone,
    },
  ]);

  const resFirst = await WhatsAppPlatformService.processWebhook(payloadDup, signPayload(payloadDup));
  const resSecond = await WhatsAppPlatformService.processWebhook(payloadDup, signPayload(payloadDup));

  if (resFirst.processedCount === 1 && resFirst.ignoredCount === 0 &&
      resSecond.processedCount === 0 && resSecond.ignoredCount === 1) {
    console.log("✔ Scenario 4 PASS: Duplicate webhook was deduplicated (ignoredCount = 1).");
  } else {
    throw new Error(`Scenario 4 FAIL: Deduplication failed. First: ${JSON.stringify(resFirst)}, Second: ${JSON.stringify(resSecond)}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 5: Delayed Responses Beyond Lease Expiry
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 5: Delayed Responses Beyond Lease Expiry ---");
  const attemptExpired = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc5_expired_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.SUBMITTING,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Delayed response test",
      claimedByWorkerId: "worker_stale_123",
      leaseExpiresAt: new Date(Date.now() - 5000), // Lease expired 5s ago
      submissionStartedAt: new Date(Date.now() - 65000),
    },
  });

  // Outbox batch claim executes crash recovery
  await WhatsAppPlatformService.claimOutboxBatch({ workerId: "recovery_worker_999", batchSize: 5 });

  const recoveredAttempt = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptExpired.id } });
  if (recoveredAttempt?.status !== WhatsAppDeliveryStatus.UNKNOWN_OUTCOME) {
    throw new Error(`Scenario 5 Step 1 FAIL: Expected UNKNOWN_OUTCOME after crash recovery, got ${recoveredAttempt?.status}`);
  }

  // Later, provider webhook arrives with biz_opaque_callback_data = attemptExpired.id
  const wamidDelayed = `wamid.sc5.delayed.${runId}`;
  const payloadDelayed = buildWebhookPayload([
    {
      id: wamidDelayed,
      status: "delivered",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
      biz_opaque_callback_data: attemptExpired.id,
    },
  ]);

  await WhatsAppPlatformService.processWebhook(payloadDelayed, signPayload(payloadDelayed));

  const afterWebhook = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptExpired.id } });
  if (afterWebhook?.status === WhatsAppDeliveryStatus.DELIVERED && afterWebhook?.providerMessageId === wamidDelayed) {
    console.log("✔ Scenario 5 PASS: Delayed response reconciled expired attempt to DELIVERED cleanly.");
  } else {
    throw new Error(`Scenario 5 FAIL: Reconciled status=${afterWebhook?.status}, providerId=${afterWebhook?.providerMessageId}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 6: Expired Worker Leases and Worker Lease Fencing
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 6: Worker Lease Fencing Protection ---");
  const attemptFencing = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc6_fencing_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.CLAIMED,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Worker lease fencing test",
      claimedByWorkerId: "worker_slow_original",
      leaseExpiresAt: new Date(Date.now() - 1000), // Expired
    },
  });

  // A new worker reclaims the attempt
  const reclaims = await prisma.$executeRaw`
    UPDATE "whatsapp_message_attempts"
    SET "claimedByWorkerId" = 'worker_fast_replacement',
        "leaseExpiresAt" = NOW() + INTERVAL '60 seconds',
        status = 'CLAIMED'::"WhatsAppDeliveryStatus"
    WHERE id = ${attemptFencing.id}::uuid;
  `;

  // Now the slow original worker tries to process and write outcome
  const mockProvider = new MetaCloudWhatsAppProvider();
  const slowWorkerOutcome = await WhatsAppPlatformService.processClaimedAttempt(
    { ...attemptFencing, claimedByWorkerId: "worker_slow_original" },
    mockProvider
  );

  if (slowWorkerOutcome.outcome === "LEASE_EXPIRED") {
    console.log("✔ Scenario 6 PASS: Worker lease fencing dropped stale write from slow worker (outcome: LEASE_EXPIRED).");
  } else {
    throw new Error(`Scenario 6 FAIL: Stale write was NOT dropped. Outcome=${slowWorkerOutcome.outcome}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 7: Worker Termination After Provider Acceptance
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 7: Worker Crash After Provider Acceptance ---");
  const wamidCrash = `wamid.sc7.crash.${runId}`;
  const attemptCrash = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc7_crash_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      status: WhatsAppDeliveryStatus.SUBMITTING,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Crash simulation test",
      claimedByWorkerId: "worker_crashed_pid_9999",
      submissionStartedAt: new Date(),
    },
  });

  // Worker crashed! No database update occurred. Status remains SUBMITTING.
  // Delivery webhook arrives referencing wamidCrash and biz_opaque_callback_data
  const payloadCrash = buildWebhookPayload([
    {
      id: wamidCrash,
      status: "delivered",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
      biz_opaque_callback_data: attemptCrash.id,
    },
  ]);

  await WhatsAppPlatformService.processWebhook(payloadCrash, signPayload(payloadCrash));

  const afterCrashRecovery = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptCrash.id } });
  if (afterCrashRecovery?.status === WhatsAppDeliveryStatus.DELIVERED && afterCrashRecovery?.providerMessageId === wamidCrash) {
    console.log("✔ Scenario 7 PASS: Orphaned attempt recovered via webhook callback data following worker crash.");
  } else {
    throw new Error(`Scenario 7 FAIL: Orphaned attempt not recovered. Status=${afterCrashRecovery?.status}, providerId=${afterCrashRecovery?.providerMessageId}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 8: Conflicting Delivery Status (FAILED after DELIVERED)
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 8: Conflicting Status (FAILED after DELIVERED) ---");
  const wamidConflict = `wamid.sc8.conflict.${runId}`;
  const attemptConflict = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc8_conflict_${runId}`,
      provider: WhatsAppProviderType.META_CLOUD_API,
      providerMessageId: wamidConflict,
      status: WhatsAppDeliveryStatus.DELIVERED,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Conflict status test",
      deliveredAt: new Date(),
    },
  });

  // Out-of-order / conflicting FAILED webhook arrives
  const payloadFailed = buildWebhookPayload([
    {
      id: wamidConflict,
      status: "failed",
      timestamp: Math.floor(Date.now() / 1000),
      recipient_id: testPhone,
      errors: [{ message: "Late simulated failure" }],
    },
  ]);

  await WhatsAppPlatformService.processWebhook(payloadFailed, signPayload(payloadFailed));

  const afterConflict = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptConflict.id } });
  if (afterConflict?.status === WhatsAppDeliveryStatus.DELIVERED) {
    console.log("✔ Scenario 8 PASS: DELIVERED status was NOT overwritten by late FAILED event.");
  } else {
    throw new Error(`Scenario 8 FAIL: DELIVERED status was overwritten by late failure: ${afterConflict?.status}`);
  }

  // -------------------------------------------------------------
  // SCENARIO 9: Quarantined Provider Denial in Production Mode
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 9: Quarantined Provider Denial in Production Mode ---");
  const origNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  WhatsAppPlatformService.clearProviderCache();

  // Create attempt configured for WebotApp
  const attemptWebot = await prisma.whatsAppMessageAttempt.create({
    data: {
      idempotencyKey: `sc9_webot_${runId}`,
      provider: WhatsAppProviderType.WEBOTAPP_GATEWAY,
      status: WhatsAppDeliveryStatus.CLAIMED,
      recipientPhone: testPhone,
      direction: "OUTBOUND",
      messageBody: "Attempt to dispatch via WebotApp in production",
      claimedByWorkerId: "worker_prod_test",
      leaseExpiresAt: new Date(Date.now() + 60000),
    },
  });

  // Set config in DB to WebotApp
  const existingConfig = await prisma.whatsAppConfig.findFirst();
  let configId = existingConfig?.id;
  if (configId) {
    await prisma.whatsAppConfig.update({
      where: { id: configId },
      data: { provider: WhatsAppProviderType.WEBOTAPP_GATEWAY },
    });
  } else {
    const createdConfig = await prisma.whatsAppConfig.create({
      data: { provider: WhatsAppProviderType.WEBOTAPP_GATEWAY, senderPhoneNumber: "7566035253" },
    });
    configId = createdConfig.id;
  }
  WhatsAppPlatformService.clearProviderCache();

  const prodProvider = await WhatsAppPlatformService.getActiveProvider();
  console.log(`Active provider resolved in production mode: ${prodProvider.constructor.name}`);

  const prodOutcome = await WhatsAppPlatformService.processClaimedAttempt(
    attemptWebot,
    prodProvider
  );

  const afterWebot = await prisma.whatsAppMessageAttempt.findUnique({ where: { id: attemptWebot.id } });

  // Restore env & config
  process.env.NODE_ENV = origNodeEnv;
  if (configId) {
    await prisma.whatsAppConfig.update({
      where: { id: configId },
      data: { provider: WhatsAppProviderType.META_CLOUD_API },
    });
  }
  WhatsAppPlatformService.clearProviderCache();

  if (prodOutcome.outcome === "DEAD_LETTER" &&
      afterWebot?.isDeadLetter === true &&
      afterWebot?.deadLetterReason === "FORBIDDEN_PROVIDER_IN_PRODUCTION" &&
      afterWebot?.status === WhatsAppDeliveryStatus.PERMANENTLY_FAILED) {
    console.log("✔ Scenario 9 PASS: Quarantined WebotApp strictly denied in production (categorized as DEAD_LETTER: FORBIDDEN_PROVIDER_IN_PRODUCTION).");
  } else {
    throw new Error(`Scenario 9 FAIL: WebotApp in production was not properly quarantined: outcome=${prodOutcome.outcome}, deadLetterReason=${afterWebot?.deadLetterReason}`);
  }

  console.log("\n=======================================================");
  console.log("✔ ALL 9 WEBHOOK RECONCILIATION & SAFETY DRILLS PASSED!");
  console.log("=======================================================\n");
}

main()
  .catch((err) => {
    console.error("❌ DRILL FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
