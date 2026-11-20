import assert from "node:assert/strict";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import type { AuthUser } from "../types";
import type { IWhatsAppProvider } from "../lib/services/whatsapp/provider.interface";
import type { ProcessedWebhookEvent } from "../lib/services/whatsapp/types";

async function main() {
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const databaseUrl = process.env.DATABASE_URL;
  assert(expectedHost?.startsWith("ep-") && databaseUrl, "Explicit isolated Neon test host and DATABASE_URL are required.");
  assert.equal(new URL(databaseUrl).hostname, expectedHost, "Refusing a database outside the explicitly selected test host.");

  const { prisma } = await import("../lib/db/prisma");
  const { WhatsAppPlatformService: service } = await import("../lib/services/whatsapp/whatsapp.service");
  const { WhatsAppConsentService: consent } = await import("../lib/services/whatsapp/consent.service");
  const { requireWhatsAppRecipientAccess } = await import("../lib/services/whatsapp/recipient-access");
  const { AppError } = await import("../lib/errors");
  const run = `whatsapp-regression-${randomUUID()}`;
  const users: AuthUser[] = ["CO_FOUNDER", "EMPLOYEE", "EMPLOYEE"].map((role, index) => ({
    id: randomUUID(), name: `${run}-${index}`, email: `${run}-${index}@example.invalid`, role: role as AuthUser["role"], isActive: true,
  }));
  const [founder, employee, other] = users;
  const phoneBase = randomInt(10000000, 99999990);
  const phones = Array.from({ length: 6 }, (_, index) => `1555${phoneBase + index}`);
  const leadIds = Array.from({ length: 62 }, () => randomUUID());
  const clientId = randomUUID();
  const emailClientId = randomUUID();
  const emailProjectId = randomUUID();
  const emailOpportunityId = randomUUID();
  const configId = randomUUID();
  const templateId = randomUUID();
  const templateKey = `${run}-template`;
  const textCalls: Array<Parameters<IWhatsAppProvider["sendMessage"]>[0]> = [];
  const templateCalls: Array<Parameters<IWhatsAppProvider["sendTemplate"]>[0]> = [];
  let failTemplate = false;
  let failSuccessPersistence = false;
  let persistenceFailureArmed = false;
  let persistenceFailures = 0;
  const transactionTarget = prisma as unknown as { $transaction: (...args: any[]) => Promise<any> };
  const originalTransaction = transactionTarget.$transaction;
  let passed = 0;
  function check(condition: unknown, label: string) {
    assert(condition, label);
    passed++;
    console.log(`PASS ${label}`);
  }
  async function denied(action: () => Promise<unknown>, status: number, label: string) {
    await assert.rejects(action, (error: unknown) => error instanceof AppError && error.statusCode === status, label);
    passed++;
    console.log(`PASS ${label}`);
  }
  const fakeProvider: IWhatsAppProvider = {
    name: "MOCK_SANDBOX",
    async sendMessage(params) {
      textCalls.push(structuredClone({ ...params, signal: undefined }));
      if (failSuccessPersistence) persistenceFailureArmed = true;
      return { success: true, status: "SENT", providerMessageId: `${run}-text-${textCalls.length}` };
    },
    async sendTemplate(params) {
      templateCalls.push(structuredClone({ ...params, signal: undefined }));
      return failTemplate
        ? { success: false, status: "FAILED", error: "MOCK_TRANSIENT_REJECTION", errorCode: 429 }
        : { success: true, status: "SENT", providerMessageId: `${run}-template-${templateCalls.length}` };
    },
    async getConnectionStatus() {
      return { provider: "MOCK_SANDBOX", connected: true, statusText: "TEST MOCK", senderNumber: "", apiVersion: "mock", isLiveSendingEnabled: false, lastCheckedAt: new Date().toISOString() };
    },
    verifyWebhookSignature(_raw, signature) { return signature === "explicit-mocked-signature"; },
    parseWebhookPayload(payload: { events: ProcessedWebhookEvent[] }) { return payload.events; },
  };
  const providerCache = service as unknown as { cachedProvider: { type: "MOCK_SANDBOX"; instance: IWhatsAppProvider } | null };
  const previousCache = providerCache.cachedProvider;
  const originalInboundHandler = consent.processInboundTextKeywords;
  const event = (suffix: string, phone = phones[0], text = "Synthetic inbound"): ProcessedWebhookEvent => ({
    eventId: `${run}-${suffix}`, provider: "MOCK_SANDBOX", eventType: "message.inbound",
    providerMessageId: `${run}-${suffix}`, recipientPhone: phone, inboundText: text, rawPayload: { synthetic: true },
  });
  const webhook = (value: ProcessedWebhookEvent) => service.processWebhook(JSON.stringify({ events: [value] }), "explicit-mocked-signature");
  console.log("REAL isolated database regression; provider dispatch and webhook signature/parser are explicitly MOCKED. No Meta delivery or signature acceptance is claimed.");

  try {
    assert.equal(await prisma.whatsAppConfig.count(), 0, "Use a clean schema-only test branch without existing WhatsApp configuration.");
    await prisma.user.createMany({ data: users });
    await prisma.whatsAppConfig.create({ data: { id: configId, provider: "MOCK_SANDBOX", isLiveSendingEnabled: false } });
    providerCache.cachedProvider = { type: "MOCK_SANDBOX", instance: fakeProvider };
    const { getWhatsAppAutomationOverview } = await import("../lib/services/whatsapp-automation.service");
    const beforeStats = (await getWhatsAppAutomationOverview()).stats;
    const statsIds = [randomUUID(), randomUUID(), randomUUID()];
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60_000);
    await prisma.communicationLog.createMany({ data: [
      { id: statsIds[0], channel: "WHATSAPP", direction: "INBOUND", status: "DELIVERED", recipientName: run, recipientPhone: phones[0], renderedBody: "Synthetic incoming counter fixture", preparedById: founder.id },
      { id: statsIds[1], channel: "WHATSAPP", direction: "OUTBOUND", status: "SENT", recipientName: run, recipientPhone: phones[0], renderedBody: "Synthetic delayed send counter fixture", preparedById: founder.id, createdAt: twoDaysAgo, sentAt: new Date() },
      { id: statsIds[2], channel: "WHATSAPP", direction: "OUTBOUND", status: "SENT", recipientName: run, recipientPhone: phones[0], renderedBody: "Synthetic old send counter fixture", preparedById: founder.id, sentAt: twoDaysAgo },
    ] });
    const afterStats = (await getWhatsAppAutomationOverview()).stats;
    check(afterStats.messagesSentToday === beforeStats.messagesSentToday + 1, "Send counter excludes inbound records and uses actual send date instead of draft creation date");
    check(afterStats.totalMessagesLogged === beforeStats.totalMessagesLogged + 3, "Logged-message total truthfully includes inbound and outbound records");
    await prisma.communicationLog.deleteMany({ where: { id: { in: statsIds } } });
    await prisma.lead.createMany({ data: leadIds.map((id, index) => ({
      id, name: `${run}-lead-${index}`, source: "OTHER" as const,
      phone: index === 0 ? `+${phones[0]}` : index === 61 ? phones[1] : index % 2 ? "not-a-phone" : "12",
      assignedToId: index === 61 ? other.id : employee.id,
      createdAt: new Date(Date.now() - (index === 0 ? 172800000 : index + 1)),
    })) });
    await prisma.messageTemplate.create({ data: { id: templateId, key: templateKey, title: "Synthetic template", body: "Hello {{first}}, {{second}}", allowedVariables: ["first", "second"] } });

    const invalidSignatureEvent = event("invalid-signature");
    await assert.rejects(() => service.processWebhook(JSON.stringify({ events: [invalidSignatureEvent] }), "explicit-invalid-mocked-signature"), /signature/i);
    check(await prisma.whatsAppWebhookEvent.count({ where: { eventId: invalidSignatureEvent.eventId } }) === 0 &&
      await prisma.communicationLog.count({ where: { providerMessageId: invalidSignatureEvent.providerMessageId } }) === 0,
      "Explicitly mocked invalid signature is rejected before event or message persistence");

    const { MetaCloudWhatsAppProvider } = await import("../lib/services/whatsapp/meta-cloud.provider");
    const testSecret = "synthetic-zero-network-hmac-key";
    const realVerifier = new MetaCloudWhatsAppProvider({
      appSecret: testSecret, phoneNumberId: "synthetic-phone", wabaId: "synthetic-waba", accessToken: "synthetic-unused-token",
      webhookVerifyToken: "synthetic-unused-verifier", apiVersion: "v26.0", senderNumber: "synthetic-sender", isLiveSendingEnabled: false,
    });
    const syntheticBody = JSON.stringify({ synthetic: true });
    const signedHeader = `sha256=${createHmac("sha256", testSecret).update(syntheticBody).digest("hex")}`;
    check(realVerifier.verifyWebhookSignature(syntheticBody, signedHeader) && !realVerifier.verifyWebhookSignature(`${syntheticBody} `, signedHeader),
      "Real HMAC verification accepts only matching synthetic payload bytes without network calls");
    check([undefined, "", "sha256=abc", `sha256=${"z".repeat(64)}`, `sha256=${"a".repeat(66)}`].every((signature) =>
      realVerifier.verifyWebhookSignature(syntheticBody, signature) === false),
      "Real HMAC verifier rejects missing, malformed-length and non-hex signatures without throwing");


    check((await consent.checkConsent(phones[2])).allowed === false, "Missing consent evidence blocks dispatch");
    await assert.rejects(() => service.sendMessage({ recipientPhone: phones[2], message: run, preparedById: founder.id }), /consent/i);
    check(textCalls.length === 0 && await prisma.whatsAppMessageAttempt.count({ where: { recipientPhone: phones[2] } }) === 0, "Missing consent creates neither provider call nor outbox attempt");
    await denied(() => requireWhatsAppRecipientAccess(employee, { phone: phones[0] }), 403, "Employee cannot bypass ownership by omitting optional CRM IDs");
    await denied(() => requireWhatsAppRecipientAccess(employee, { phone: phones[1], leadId: leadIds[0] }), 400, "Linked recipient number must match the CRM lead");
    await denied(() => requireWhatsAppRecipientAccess(employee, { phone: phones[1], leadId: leadIds[61] }), 403, "Employee cannot dispatch to an unrelated lead");
    await requireWhatsAppRecipientAccess(employee, { phone: phones[0], leadId: leadIds[0] });
    check(true, "Employee can access the assigned lead with its exact number");

    const oldContactEvent = event("old-contact");
    check((await webhook(oldContactEvent)).processedCount === 1, "Inbound event commits successfully");
    const oldContactLog = await prisma.communicationLog.findFirstOrThrow({ where: { providerMessageId: oldContactEvent.providerMessageId } });
    check(oldContactLog.leadId === leadIds[0] && oldContactLog.preparedById === employee.id, "Exact inbound matching finds the older contact beyond fifty newer invalid-number records");
    check((await webhook(oldContactEvent)).ignoredCount === 1, "Repeated webhook event is ignored");
    check(await prisma.communicationLog.count({ where: { providerMessageId: oldContactEvent.providerMessageId } }) === 1, "Repeated event creates exactly one communication log");
    const concurrentEvent = event("concurrent-inbound");
    const duplicateResults = await Promise.all([webhook(concurrentEvent), webhook(concurrentEvent)]);
    check(duplicateResults.reduce((sum, result) => sum + result.processedCount, 0) === 1 && duplicateResults.reduce((sum, result) => sum + result.ignoredCount, 0) === 1, "Concurrent duplicate webhook processing commits exactly once");

    await prisma.client.create({ data: { id: clientId, name: `${run}-ambiguous`, phone: phones[0], assignedToId: other.id } });
    const ambiguousEvent = event("ambiguous");
    await webhook(ambiguousEvent);
    const ambiguousLog = await prisma.communicationLog.findFirstOrThrow({ where: { providerMessageId: ambiguousEvent.providerMessageId } });
    check(ambiguousLog.leadId === null && ambiguousLog.clientId === null, "Ambiguous phone matches stay unlinked for review");

    await consent.setConsent({ phone: phones[3], status: "OPTED_IN", consentSource: "SYNTHETIC_TEST" });
    const rollbackEvent = event("rollback", phones[3], "stop");
    consent.processInboundTextKeywords = async (phone, text, tx) => {
      await originalInboundHandler.call(consent, phone, text, tx);
      throw new Error("SYNTHETIC_DOWNSTREAM_FAILURE");
    };
    try { await assert.rejects(() => webhook(rollbackEvent), /SYNTHETIC_DOWNSTREAM_FAILURE/); }
    finally { consent.processInboundTextKeywords = originalInboundHandler; }
    check(await prisma.whatsAppWebhookEvent.count({ where: { eventId: rollbackEvent.eventId } }) === 0, "Downstream failure rolls back webhook replay marker");
    check((await consent.checkConsent(phones[3])).allowed === true, "Downstream failure rolls back the inbound opt-out write");
    check(await prisma.communicationLog.count({ where: { providerMessageId: rollbackEvent.providerMessageId } }) === 0, "Failed webhook transaction leaves no partial communication");
    check((await webhook(rollbackEvent)).processedCount === 1 && (await consent.checkConsent(phones[3])).allowed === false, "A rolled-back event can retry and commit its opt-out normally");

    await consent.setConsent({ phone: phones[2], status: "OPTED_IN", consentSource: "SYNTHETIC_TEST" });
    const key = `${run}-concurrent-send`;
    const send = () => service.sendMessage({ recipientPhone: phones[2], message: `${run}-outbound`, preparedById: founder.id, idempotencyKey: key });
    const sendResults = await Promise.all([send(), send()]);
    check(sendResults.every((result) => result.success) && sendResults[0].messageId === sendResults[1].messageId, "Concurrent identical dispatches return the same attempt");
    check(textCalls.length === 1, "Concurrent identical dispatches call the mocked provider exactly once");
    check(await prisma.whatsAppMessageAttempt.count({ where: { idempotencyKey: key } }) === 1, "Concurrent dispatch creates one outbox attempt");
    check(await prisma.communicationLog.count({ where: { renderedBody: `${run}-outbound` } }) === 1, "Unique-key race leaves no orphan communication log");

    const unknownKey = `${run}-accepted-persistence-failure`;
    const unknownParams = { recipientPhone: phones[2], message: `${run}-accepted-before-db-failure`, preparedById: founder.id, idempotencyKey: unknownKey };
    const callsBeforePersistenceFailure = textCalls.length;
    failSuccessPersistence = true;
    transactionTarget.$transaction = (...args: any[]) => {
      if (persistenceFailureArmed) {
        persistenceFailureArmed = false;
        persistenceFailures++;
        const [operation, options] = args;
        assert.equal(typeof operation, "function", "Inject failure only into the post-acceptance persistence transaction");
        return originalTransaction.call(prisma, async (tx: unknown) => {
          await operation(tx);
          throw new Error("SYNTHETIC_SUCCESS_PERSISTENCE_FAILURE");
        }, options);
      }
      return originalTransaction.apply(prisma, args);
    };
    try {
      const result = await service.sendMessage(unknownParams);
      check(result.status === "UNKNOWN_OUTCOME" && result.success === false && persistenceFailures === 1,
        "A single persistence failure after mocked provider acceptance becomes UNKNOWN_OUTCOME");
    } finally {
      transactionTarget.$transaction = originalTransaction;
      failSuccessPersistence = false;
      persistenceFailureArmed = false;
    }
    const unknownAttempt = await prisma.whatsAppMessageAttempt.findUniqueOrThrow({ where: { idempotencyKey: unknownKey }, include: { communicationLog: true } });
    check(unknownAttempt.status === "UNKNOWN_OUTCOME" && unknownAttempt.providerMessageId === null && unknownAttempt.leaseExpiresAt === null &&
      unknownAttempt.communicationLog?.status === "PREPARED" && unknownAttempt.communicationLog.providerMessageId === null && unknownAttempt.communicationLog.sentAt === null,
      "Failed success transaction leaves no false SENT message or provider identifier and retains review state");
    const reclaimed = await service.claimOutboxBatch({ workerId: `${run}-unknown-retry-check` });
    const repeatedUnknown = await service.sendMessage(unknownParams);
    check(reclaimed.every((attempt) => attempt.id !== unknownAttempt.id) && repeatedUnknown.status === "UNKNOWN_OUTCOME" &&
      textCalls.length === callsBeforePersistenceFailure + 1,
      "Unknown outcomes are excluded from automatic retries and idempotent resubmission never sends again");

    await consent.setConsent({ phone: phones[4], status: "OPTED_IN", consentSource: "SYNTHETIC_TEST" });
    const templateParams = { recipientPhone: phones[4], templateName: templateKey, languageCode: "hi", variables: { second: "B", first: "A" }, preparedById: founder.id, idempotencyKey: `${run}-retry-template` };
    failTemplate = true;
    const firstTemplate = await service.sendTemplate(templateParams);
    check(firstTemplate.status === "FAILED" && firstTemplate.success === false, "Explicit mocked transient rejection enters retryable failure");
    let retryAttempt = await prisma.whatsAppMessageAttempt.findUniqueOrThrow({ where: { idempotencyKey: templateParams.idempotencyKey } });
    const expectedParameters = [{ type: "text", text: "A" }, { type: "text", text: "B" }];
    check(retryAttempt.templateLanguageCode === "hi", "Template language is persisted before dispatch");
    assert.deepEqual(retryAttempt.templateParameters, expectedParameters);
    check(true, "Template parameters follow placeholder order rather than browser object insertion order");
    retryAttempt = await prisma.whatsAppMessageAttempt.update({ where: { id: retryAttempt.id }, data: { status: "CLAIMED", claimedByWorkerId: `${run}-retry`, leaseExpiresAt: new Date(Date.now() + 60000) } });
    failTemplate = false;
    check((await service.processClaimedAttempt(retryAttempt, fakeProvider)).outcome === "SENT", "Worker can retry the persisted template");
    assert.deepEqual(templateCalls[1].parameters, expectedParameters);
    check(templateCalls[1].languageCode === "hi", "Retry preserves template language and exact parameters");
    check((await service.sendTemplate(templateParams)).success === true && templateCalls.length === 2, "Template idempotency survives JSONB key ordering without another provider call");

    await consent.setConsent({ phone: phones[5], status: "OPTED_IN", consentSource: "SYNTHETIC_TEST" });
    failTemplate = true;
    const blockedKey = `${run}-optout-retry`;
    await service.sendTemplate({ ...templateParams, recipientPhone: phones[5], idempotencyKey: blockedKey });
    const blockedAttempt = await prisma.whatsAppMessageAttempt.findUniqueOrThrow({ where: { idempotencyKey: blockedKey } });
    await consent.setConsent({ phone: phones[5], status: "OPTED_OUT", consentSource: "SYNTHETIC_TEST" });
    const claimedBlockedAttempt = await prisma.whatsAppMessageAttempt.update({ where: { id: blockedAttempt.id }, data: { status: "CLAIMED", claimedByWorkerId: `${run}-blocked`, leaseExpiresAt: new Date(Date.now() + 60000) } });
    const callsBeforeOptOutRetry = templateCalls.length;
    failTemplate = false;
    check((await service.processClaimedAttempt(claimedBlockedAttempt, fakeProvider)).outcome === "DEAD_LETTER", "Opt-out before retry stops queued dispatch");
    check(templateCalls.length === callsBeforeOptOutRetry, "Opt-out retry never calls the mocked provider");
    check((await prisma.whatsAppMessageAttempt.findUniqueOrThrow({ where: { id: blockedAttempt.id } })).isDeadLetter, "Opt-out attempt is retained for review rather than retried");
    // Connected legacy APIs must enforce the same recipient scope as WhatsApp Studio.
    const legacy = await import("../lib/services/communication.service");
    const unknownStatusBefore = unknownAttempt.communicationLog!.status;
    await denied(() => legacy.markCommunicationSent(unknownAttempt.communicationLogId!, founder.id), 409,
      "An unknown provider outcome cannot be overwritten by manual confirmation");
    check((await prisma.communicationLog.findUniqueOrThrow({ where: { id: unknownAttempt.communicationLogId! } })).status === unknownStatusBefore,
      "Rejected manual confirmation preserves unknown-outcome history");
    const legacyTextCalls = textCalls.length;
    const legacyTemplateCalls = templateCalls.length;
    const legacyPrepare = { recipientName: `${run}-legacy`, recipientPhone: phones[0], customBody: `${run}-legacy-text`, preparedById: employee.id };
    await denied(() => legacy.sendCommunicationDirect({ userId: employee.id, prepareParams: legacyPrepare }), 403,
      "Legacy direct text cannot bypass scope by omitting CRM IDs");
    await denied(() => legacy.sendCommunicationDirect({ userId: employee.id, prepareParams: {
      ...legacyPrepare, customBody: undefined, templateKey, variables: { first: "A", second: "B" },
    } }), 403, "Legacy template early branch cannot bypass scope by omitting CRM IDs");
    await denied(() => legacy.sendCommunicationDirect({ userId: employee.id, prepareParams: {
      ...legacyPrepare, recipientPhone: phones[1], leadId: leadIds[61],
    } }), 403, "Legacy direct text rejects a lead owned by another employee");
    await denied(() => legacy.sendCommunicationDirect({ userId: employee.id, prepareParams: {
      ...legacyPrepare, customBody: undefined, templateKey, variables: { first: "A", second: "B" }, leadId: leadIds[0], recipientPhone: phones[1],
    } }), 400, "Legacy template rejects a phone that differs from its authorized lead");
    await denied(() => legacy.sendCommunicationDirect({ communicationId: oldContactLog.id, userId: other.id }), 403,
      "Legacy existing communication cannot be dispatched by another employee");
    const staleScopeLog = await prisma.communicationLog.create({ data: {
      channel: "WHATSAPP", preparedById: employee.id, recipientName: `${run}-stale-scope`, recipientPhone: phones[1], leadId: leadIds[61], renderedBody: `${run}-stale-scope`,
    } });
    await denied(() => legacy.sendCommunicationDirect({ communicationId: staleScopeLog.id, userId: employee.id }), 403,
      "Legacy existing communication rechecks current CRM ownership even for its original preparer");
    await denied(() => legacy.prepareCommunication({ ...legacyPrepare, recipientPhone: phones[1], leadId: leadIds[61] }), 403,
      "WhatsApp preparation rejects arbitrary CRM associations before writing a log");
    check(textCalls.length === legacyTextCalls && templateCalls.length === legacyTemplateCalls &&
      await prisma.communicationLog.count({ where: { renderedBody: legacyPrepare.customBody } }) === 0,
      "Rejected legacy sends and preparation cause no provider calls or partial preparation records");
    await consent.setConsent({ phone: phones[0], status: "OPTED_IN", consentSource: "SYNTHETIC_TEST" });
    check((await legacy.sendCommunicationDirect({ userId: employee.id, prepareParams: { ...legacyPrepare, leadId: leadIds[0] } })).success &&
      textCalls.length === legacyTextCalls + 1,
      "Assigned employee can use legacy direct send through the explicitly mocked provider");
    check((await legacy.sendCommunicationDirect({ userId: employee.id, prepareParams: {
      ...legacyPrepare, customBody: undefined, templateKey, variables: { first: "A", second: "B" }, leadId: leadIds[0],
    } })).success && templateCalls.length === legacyTemplateCalls + 1,
      "Assigned employee can use legacy template send through the explicitly mocked provider");
    await denied(() => legacy.markCommunicationSent(staleScopeLog.id, employee.id), 403,
      "Manual WhatsApp confirmation rechecks current recipient ownership");
    const preparedForRepeat = await legacy.prepareCommunication({ ...legacyPrepare, customBody: `${run}-repeat-existing`, leadId: leadIds[0] });
    const callsBeforeRepeat = textCalls.length;
    const repeatResults = await Promise.all([
      legacy.sendCommunicationDirect({ userId: employee.id, communicationId: preparedForRepeat.communication.id }),
      legacy.sendCommunicationDirect({ userId: employee.id, communicationId: preparedForRepeat.communication.id }),
    ]);
    const repeatAgain = await legacy.sendCommunicationDirect({ userId: employee.id, communicationId: preparedForRepeat.communication.id });
    check(repeatResults.every((result) => result.success) && repeatAgain.success &&
      repeatResults[0].attemptId === repeatResults[1].attemptId && repeatAgain.attemptId === repeatResults[0].attemptId && textCalls.length === callsBeforeRepeat + 1,
      "Repeated and concurrent legacy communication IDs return one attempt and dispatch exactly once");
    check(await prisma.whatsAppMessageAttempt.count({ where: { idempotencyKey: `legacy-communication:${preparedForRepeat.communication.id}` } }) === 1,
      "Existing communication idempotency is persisted with its deterministic key");
    check((await prisma.whatsAppMessageAttempt.findUniqueOrThrow({ where: { idempotencyKey: `legacy-communication:${preparedForRepeat.communication.id}` } })).communicationLogId === preparedForRepeat.communication.id,
      "Legacy delivery retains its original prepared communication instead of creating a disconnected history");
    await denied(() => legacy.markCommunicationSent(preparedForRepeat.communication.id, employee.id), 409,
      "Provider delivery cannot be downgraded to a manual confirmation");
    const manual = await legacy.prepareCommunication({ ...legacyPrepare, customBody: `${run}-manual-only`, leadId: leadIds[0] });
    const manuallySent = await legacy.markCommunicationSent(manual.communication.id, employee.id);
    check(manuallySent.status === "SENT_MANUAL" && manuallySent.sentAt !== null, "An owned manual draft can be explicitly confirmed");
    await denied(() => legacy.markCommunicationSent(manual.communication.id, employee.id), 409, "Manual confirmation cannot rewrite an existing send timestamp");
    await denied(() => legacy.sendCommunicationDirect({ userId: employee.id, communicationId: manual.communication.id }), 409,
      "An already manually sent communication cannot be dispatched again through the provider");
    const racingManual = await legacy.prepareCommunication({ ...legacyPrepare, customBody: `${run}-manual-provider-race`, leadId: leadIds[0] });
    const callsBeforeManualRace = textCalls.length;
    const race = await Promise.allSettled([
      legacy.markCommunicationSent(racingManual.communication.id, employee.id),
      legacy.sendCommunicationDirect({ userId: employee.id, communicationId: racingManual.communication.id }),
    ]);
    const raceLog = await prisma.communicationLog.findUniqueOrThrow({ where: { id: racingManual.communication.id }, include: { attempts: true } });
    check(race.filter((result) => result.status === "fulfilled").length === 1 &&
      ((raceLog.status === "SENT_MANUAL" && raceLog.attempts.length === 0 && textCalls.length === callsBeforeManualRace) ||
       (raceLog.status === "SENT" && raceLog.attempts.length === 1 && textCalls.length === callsBeforeManualRace + 1)),
      "Concurrent manual confirmation and provider send produce one coherent delivery outcome");

    await prisma.client.create({ data: { id: emailClientId, name: `${run}-email-client`, assignedToId: employee.id } });
    await prisma.project.create({ data: { id: emailProjectId, clientId, name: `${run}-email-project`, serviceType: "OTHER", ownerId: other.id } });
    await prisma.opportunity.create({ data: { id: emailOpportunityId, opportunityNumber: `${run}-email-opportunity`, clientId, relatedProjectId: emailProjectId, title: `${run}-email-opportunity`, assignedToId: other.id, createdById: other.id } });
    const emailDraft = { preparedById: employee.id, recipientName: `${run}-email-scoped`, recipientEmail: `${run}@example.invalid`, channel: "EMAIL" as const, customBody: `${run}-email-scoped-draft` };
    await denied(() => legacy.prepareCommunication({ ...emailDraft, clientId }), 403, "Email drafts cannot link another employee's client");
    await denied(() => legacy.prepareCommunication({ ...emailDraft, projectId: emailProjectId }), 403, "Email drafts cannot link an unrelated project without a client ID");
    await denied(() => legacy.prepareCommunication({ ...emailDraft, leadId: leadIds[61] }), 403, "Email drafts cannot link an unrelated lead without a WhatsApp phone rule");
    await denied(() => legacy.prepareCommunication({ ...emailDraft, opportunityId: emailOpportunityId }), 403, "Email drafts cannot link an unrelated opportunity");
    const linkedEmail = await legacy.prepareCommunication({ ...emailDraft, clientId: emailClientId });
    check(linkedEmail.communication.clientId === emailClientId && linkedEmail.communication.channel === "EMAIL", "Email drafts preserve legitimate assigned client linkage");
    const email = await legacy.prepareCommunication({ preparedById: employee.id, recipientName: `${run}-email`, recipientEmail: `${run}@example.invalid`, channel: "EMAIL", customBody: "Synthetic internal email draft" });
    check(email.communication.channel === "EMAIL" && email.whatsAppUrl === null,
      "Authenticated email preparation remains available without WhatsApp dispatch");
    await prisma.user.update({ where: { id: other.id }, data: { isActive: false } });
    await denied(() => legacy.sendCommunicationDirect({ userId: other.id, prepareParams: { ...legacyPrepare, preparedById: other.id, leadId: leadIds[61], recipientPhone: phones[1] } }), 401,
      "Legacy dispatch refreshes and rejects inactive actor state");
    await prisma.user.update({ where: { id: other.id }, data: { isActive: true, role: "INTERN" } });
    await denied(() => legacy.sendCommunicationDirect({ userId: other.id, prepareParams: { ...legacyPrepare, preparedById: other.id, leadId: leadIds[61], recipientPhone: phones[1] } }), 403,
      "Legacy dispatch refreshes the role and forbids interns");
    await denied(() => legacy.prepareCommunication({ ...emailDraft, preparedById: other.id, clientId: emailClientId }), 403,
      "Intern email preparation cannot link another employee's client");
    await denied(() => legacy.prepareCommunication({ ...emailDraft, preparedById: other.id, leadId: leadIds[0] }), 403,
      "Intern email preparation cannot bypass lead access restrictions");
    await denied(() => legacy.prepareCommunication({ ...emailDraft, preparedById: other.id, opportunityId: emailOpportunityId }), 403,
      "Intern email preparation cannot link financial opportunity records even when previously assigned");


    console.log(`WhatsApp mocked-provider regression: ${passed} assertions passed. Real provider acceptance: NOT RUN.`);
  } finally {
    transactionTarget.$transaction = originalTransaction;
    failSuccessPersistence = false;
    persistenceFailureArmed = false;
    consent.processInboundTextKeywords = originalInboundHandler;
    providerCache.cachedProvider = previousCache;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.whatsAppMessageAttempt.deleteMany({ where: { idempotencyKey: { startsWith: run } } });
        await tx.communicationLog.deleteMany({ where: { OR: [{ preparedById: { in: users.map((user) => user.id) } }, { providerMessageId: { startsWith: run } }] } });
        await tx.whatsAppWebhookEvent.deleteMany({ where: { eventId: { startsWith: run } } });
        await tx.whatsAppConsent.deleteMany({ where: { phoneNumber: { in: phones } } });
        await tx.messageTemplate.deleteMany({ where: { id: templateId } });
        await tx.whatsAppConfig.deleteMany({ where: { id: configId } });
        await tx.opportunity.deleteMany({ where: { id: emailOpportunityId } });
        await tx.project.deleteMany({ where: { id: emailProjectId } });
        await tx.lead.deleteMany({ where: { id: { in: leadIds } } });
        await tx.client.deleteMany({ where: { id: { in: [clientId, emailClientId] } } });
        await tx.activityLog.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await tx.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
      }, { timeout: 20000 });
    } finally { await prisma.$disconnect(); }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof assert.AssertionError ? error.message : "WhatsApp mock regression failed in the isolated test environment.");
  process.exitCode = 1;
});
