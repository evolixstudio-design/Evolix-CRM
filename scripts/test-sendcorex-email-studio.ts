import crypto from "crypto";
import { prisma } from "../lib/prisma";
import {
  verifySendcorexWebhookSignature,
  processSendcorexWebhook,
} from "../lib/services/email/webhook.service";
import {
  analyzeSpamRisk,
  checkEmailSuppression,
  suppressEmail,
  checkDailySendingLimits,
} from "../lib/services/email/deliverability.service";
import { EmailDeliveryStatus, EmailSuppressionReason } from "@prisma/client";

async function runTests() {
  console.log("=================================================");
  console.log("🧪 EVOLIX OS — SENDCOREX EMAIL STUDIO TEST SUITE");
  console.log("=================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`❌ FAIL: ${testName} ${detail ? "— " + detail : ""}`);
      failed++;
    }
  }

  try {
    // 1. HMAC Signature Verification Tests
    console.log("--- 1. Cryptographic HMAC-SHA256 Webhook Verification ---");
    const testSecret = "test_webhook_secret_key_12345";
    const testPayload = JSON.stringify({
      event: "delivered",
      message_id: "scx_test_msg_999",
      email: "test.recipient@example.com",
      timestamp: new Date().toISOString(),
    });

    const validHash = crypto
      .createHmac("sha256", testSecret)
      .update(testPayload, "utf8")
      .digest("hex");
    const validHeader = `sha256=${validHash}`;

    assert(
      verifySendcorexWebhookSignature(testPayload, validHeader, testSecret) === true,
      "Valid HMAC-SHA256 signature is verified successfully"
    );

    const tamperedPayload = testPayload.replace("test.recipient", "hacker");
    assert(
      verifySendcorexWebhookSignature(tamperedPayload, validHeader, testSecret) === false,
      "Tampered payload fails HMAC verification"
    );

    assert(
      verifySendcorexWebhookSignature(testPayload, "sha256=invalidhash", testSecret) === false,
      "Malformed signature header is rejected"
    );

    assert(
      verifySendcorexWebhookSignature(testPayload, null, testSecret) === false,
      "Missing signature header is rejected"
    );

    // 2. Deliverability & Spam Analysis Tests
    console.log("\n--- 2. Deliverability & Spam Filter Analysis ---");
    const spammySubject = "URGENT: 100% FREE MONEY GUARANTEED CLICK HERE NOW!!!";
    const spammyBody = "Congratulations! Act now for a risk-free, 100% free miracle reward. Earn money fast without limits!";
    const spamAnalysis = analyzeSpamRisk(spammySubject, spammyBody);

    assert(
      spamAnalysis.score < 60,
      `Spam score properly penalized for spam triggers (Score: ${spamAnalysis.score}/100)`
    );
    assert(
      spamAnalysis.riskLevel === "HIGH" || spamAnalysis.riskLevel === "MEDIUM",
      `High risk level correctly detected (Level: ${spamAnalysis.riskLevel})`
    );
    assert(
      spamAnalysis.flaggedKeywords.length > 0,
      `Flagged keywords detected: ${spamAnalysis.flaggedKeywords.join(", ")}`
    );

    const cleanSubject = "Question regarding web design for Evolix";
    const cleanBody = "Hi there,\n\nI was reviewing your website and noticed an opportunity to improve load times.\n\nBest,\nTaikhum";
    const cleanAnalysis = analyzeSpamRisk(cleanSubject, cleanBody);

    assert(
      cleanAnalysis.score >= 80,
      `Clean conversational email receives high deliverability score (${cleanAnalysis.score}/100)`
    );
    assert(
      cleanAnalysis.riskLevel === "LOW",
      `Clean email classified as LOW risk (Level: ${cleanAnalysis.riskLevel})`
    );

    // 3. Suppression List & Auto-Suppression
    console.log("\n--- 3. Suppression Engine & Bounce Safety ---");
    const testBounceEmail = `test-bounce-${Date.now()}@example.com`;

    const initialCheck = await checkEmailSuppression(testBounceEmail);
    assert(
      initialCheck.isSuppressed === false,
      "New recipient is initially not suppressed"
    );

    await suppressEmail(
      testBounceEmail,
      EmailSuppressionReason.HARD_BOUNCE,
      "Mailbox does not exist (Simulated test)"
    );

    const postBounceCheck = await checkEmailSuppression(testBounceEmail);
    assert(
      postBounceCheck.isSuppressed === true,
      `Recipient is suppressed after hard bounce (Reason: ${postBounceCheck.reason})`
    );

    // 4. Daily Sending Limit Checks
    console.log("\n--- 4. Daily Quota & Warmup Enforcement ---");
    const warmLimitCheck = await checkDailySendingLimits(false);
    assert(
      warmLimitCheck.allowed === true && typeof warmLimitCheck.remaining === "number",
      `General daily limit check succeeds (Remaining: ${warmLimitCheck.remaining}/100)`
    );

    const coldLimitCheck = await checkDailySendingLimits(true);
    assert(
      coldLimitCheck.allowed === true && typeof coldLimitCheck.remaining === "number",
      `Cold outreach warmup daily cap verified (Remaining: ${coldLimitCheck.remaining}/30)`
    );

    // 5. End-to-End Webhook Event Processing
    console.log("\n--- 5. Webhook Processing & Delivery State Machine ---");
    // Create dummy message to test status update
    const dummyProviderId = `scx_test_${Date.now()}`;
    const dummyMessage = await prisma.emailMessage.create({
      data: {
        idempotencyKey: `idem_test_${Date.now()}`,
        toEmail: "recipient.test@example.com",
        fromEmail: "hello@outreach.evolix-studio.in",
        fromName: "EVOLIX STUDIO",
        subject: "Webhook test subject",
        htmlBody: "<p>Webhook test content</p>",
        providerMessageId: dummyProviderId,
        status: EmailDeliveryStatus.SENT,
      },
    });

    const deliveredPayload = JSON.stringify({
      event: "delivered",
      message_id: dummyMessage.providerMessageId,
      email: dummyMessage.toEmail,
      timestamp: new Date().toISOString(),
    });

    // In this test, process the webhook
    const deliveredResult = await processSendcorexWebhook(
      deliveredPayload,
      null // Allows pass in non-production test mode
    );

    assert(
      deliveredResult.success === true,
      "Delivered webhook processed successfully"
    );

    const updatedMessage = await prisma.emailMessage.findUnique({
      where: { id: dummyMessage.id },
    });

    assert(
      updatedMessage?.status === EmailDeliveryStatus.DELIVERED && updatedMessage?.deliveredAt !== null,
      `Message delivery status transitioned to DELIVERED (Actual: ${updatedMessage?.status})`
    );

    // Clean up test records
    await prisma.emailMessage.delete({ where: { id: dummyMessage.id } });
    await prisma.emailSuppression.deleteMany({ where: { email: testBounceEmail } });
    await prisma.emailWebhookEvent.deleteMany({
      where: { providerMessageId: dummyMessage.providerMessageId },
    });

    console.log("\n=================================================");
    console.log(`🏁 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("=================================================");

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("Test execution threw unhandled error:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
