import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { encryptCredentialSecret } from "../lib/security/credential-encryption";

async function main() {
  const key = randomBytes(32), mailboxId = randomUUID(), actorId = randomUUID();
  process.env.CREDENTIAL_ENCRYPTION_KEYS = JSON.stringify({ v1: key.toString("base64") });
  process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY = "v1";
  process.env.SENDCOREX_FROM_EMAIL = "hello@example.invalid";
  process.env.SENDCOREX_TEST_RECIPIENTS = "approved@example.invalid";
  process.env.APP_ENV = "staging";
  process.env.SENDCOREX_INBOX_ENABLED = "true";
  let mailbox: any = { id: mailboxId, email: process.env.SENDCOREX_FROM_EMAIL, encryptedTokens: encryptCredentialSecret(JSON.stringify({ token: "fixture-access-token-original", refresh_token: "fixture-refresh-token-original" }), mailboxId, key, "v1"), connectionState: "CONNECTED", refreshNonce: null, cursor: null, updatedAt: new Date() };
  const imported = new Map<string, any>(); const activities: any[] = [];
  let duplicateContacts = false, uid = "fixture-uid-1", expired = false, expiringIdentity = false, staticExpired = false, refreshFailed = false, refreshCalls = 0, requests = 0;
  const db: any = {
    emailMailbox: {
      findUnique: async () => ({ ...mailbox }), findUniqueOrThrow: async () => ({ ...mailbox }),
      update: async ({ data }: any) => { Object.assign(mailbox, data, { updatedAt: new Date() }); return { ...mailbox }; },
      updateMany: async ({ where, data }: any) => { if (("refreshNonce" in where && where.refreshNonce !== mailbox.refreshNonce) || (where.connectionState && where.connectionState !== mailbox.connectionState)) return { count: 0 }; Object.assign(mailbox, data); return { count: 1 }; },
      upsert: async ({ update }: any) => { Object.assign(mailbox, update, { updatedAt: new Date() }); return { ...mailbox }; },
    },
    user: { findUnique: async () => ({ role: "CO_FOUNDER", isActive: true }) },
    lead: { findMany: async () => duplicateContacts ? [{ id: randomUUID() }, { id: randomUUID() }] : [{ id: actorId }] },
    emailInboxMessage: { findUnique: async ({ where }: any) => imported.get(where.mailboxId_providerUid.providerUid), create: async ({ data }: any) => { const value = { id: randomUUID(), ...data }; imported.set(data.providerUid, value); return value; } },
    leadActivity: { create: async ({ data }: any) => { activities.push(data); return data; } },
    $executeRaw: async () => 1,
  };
  let queue = Promise.resolve();
  db.$transaction = (fn: any) => { const next = queue.then(() => fn(db)); queue = next.catch(() => {}); return next; };
  Object.assign(globalThis, { prisma: db });
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    requests++;
    const body = JSON.parse(String(init?.body));
    if (String(url).endsWith("/token/refresh")) {
      refreshCalls++; assert.equal(mailbox.connectionState, "REFRESHING", "lease committed before consuming the single-use refresh token");
      if (refreshFailed) throw new Error("synthetic interrupted refresh");
      return Response.json({ type: "SUCCESS", data: { token: "fixture-access-token-rotated", refresh_token: "fixture-refresh-token-rotated", expires_at: "2026-12-01T01:00:00Z", refresh_expires_at: "2026-12-15T01:00:00Z" } });
    }
    if ((expired && (init?.headers as any)?.Authorization === "fixture-access-token-original") || (staticExpired && (init?.headers as any)?.Authorization === "fixture-access-token-static")) return Response.json({ type: "ERROR", code: "TOKEN_EXPIRED" }, { status: 401 });
    const command = body.commands[0];
    if (command.command === "whoami") return Response.json({ type: "SUCCESS", results: [{ type: "SUCCESS", data: { mailbox: { email: mailbox.email }, token: { type: "mailbox_token", expires_at: expiringIdentity ? new Date(Date.now() + 3600000).toISOString() : null } } }] });
    if (command.command === "search") {
      assert.equal(command.args.query, "approved@example.invalid"); assert.equal(command.args.field, "from");
      return Response.json({ type: "SUCCESS", results: [{ type: "SUCCESS", data: { messages: [{ message_uid: uid, from_email: "approved@example.invalid" }, { message_uid: "unrelated", from_email: "other@example.invalid" }], has_more: false, next_cursor: null } }] });
    }
    assert.equal(command.command, "get_messages"); assert(!command.args.ids.includes("unrelated"));
    return Response.json({ type: "SUCCESS", results: [{ type: "SUCCESS", data: { messages: [{ message_uid: uid, thread_id: "fixture-thread", from_email: "approved@example.invalid", subject: "Reply fixture", received_at: "2026-11-30T12:00:00Z", to: [{ email: "hello@example.invalid" }], folders: ["INBOX"], body: { html: "<p>Reply</p><script>alert(1)</script>" } }] } }] });
  };
  try {
    const { syncMailbox, mailboxStatus, mailboxBodyText, connectMailbox } = await import("../lib/services/email/mailbox.service");
    process.env.SENDCOREX_INBOX_ENABLED = "false";
    await assert.rejects(() => syncMailbox(actorId)); assert.equal(requests, 0);
    process.env.SENDCOREX_INBOX_ENABLED = "true";
    const status = await mailboxStatus(); assert(status.connected); assert(!JSON.stringify(status).includes("ciphertext"));
    assert.equal((await syncMailbox(actorId)).imported, 1); assert.equal(activities.length, 1); assert.equal(activities[0].userId, actorId);
    assert.equal((await syncMailbox(actorId)).imported, 0); assert.equal(activities.length, 1);
    assert.equal(imported.size, 1); assert(!imported.get(uid).textBody.includes("alert"));
    duplicateContacts = true; uid = "fixture-uid-2";
    await syncMailbox(actorId); assert.equal(imported.get(uid).leadId, null); assert.equal(activities.length, 1);
    assert(!mailboxBodyText({ html: "<style>private css</style><p>Hello &amp; goodbye</p>" }).includes("private css"));
    expired = true; await syncMailbox(actorId); assert.equal(refreshCalls, 1); assert.equal(mailbox.connectionState, "CONNECTED");
    assert(!JSON.stringify(mailbox.encryptedTokens).includes("rotated"));
    mailbox.encryptedTokens = encryptCredentialSecret(JSON.stringify({ token: "fixture-access-token-original", refresh_token: "fixture-refresh-token-original" }), mailboxId, key, "v1");
    refreshFailed = true; await assert.rejects(() => syncMailbox(actorId)); assert.equal(mailbox.connectionState, "REFRESHING");
    const before = refreshCalls; await assert.rejects(() => syncMailbox(actorId)); assert.equal(refreshCalls, before, "an uncertain single-use refresh must never be retried");
    mailbox.updatedAt = new Date(Date.now() - 31000);
    expiringIdentity = true;
    await assert.rejects(() => connectMailbox({ accessToken: "fixture-access-token-static" }), /matching refresh token/);
    assert.equal(refreshCalls, before, "reject incomplete expiring credentials without consuming any refresh token");
    expiringIdentity = false;
    const connected = await connectMailbox({ accessToken: "fixture-access-token-static" });
    assert(connected.connected); assert.equal(refreshCalls, before, "single mailbox API token must not call the legacy refresh endpoint");
    assert(!JSON.stringify(mailbox.encryptedTokens).includes("fixture-access-token-static"));
    staticExpired = true; await assert.rejects(() => syncMailbox(actorId));
    assert.equal(mailbox.connectionState, "RECONNECT_REQUIRED"); assert.equal(refreshCalls, before);
    expired = false; staticExpired = false; refreshFailed = false;
    const connectedPair = await connectMailbox({ accessToken: "fixture-access-token-original", refreshToken: "fixture-refresh-token-original" });
    assert(connectedPair.connected); assert.equal(refreshCalls, before + 1, "the matching pair is rotated exactly once and persisted on connection");
    const { controlledEmailMode, emailDailyLimit } = await import("../lib/services/email/policy");
    process.env.SENDCOREX_TRANSACTIONAL_ENABLED = "true"; assert(controlledEmailMode(), "staging cannot enable broad customer sending");
    process.env.APP_ENV = "production"; assert(!controlledEmailMode()); process.env.SENDCOREX_DAILY_LIMIT = "101"; assert.equal(emailDailyLimit(), 0);
    console.log("PASS mailbox service: encrypted status, disabled gate, approved-only import, deduplication, activity mapping, ambiguous lead isolation, inert HTML, durable rotation, interrupted-refresh fail-closed, single read-only API token, token expiry without legacy refresh, production sending gate/quota");
  } finally { globalThis.fetch = original; key.fill(0); }
}
main().catch(error => { console.error("Mailbox service regression failed:", error instanceof assert.AssertionError ? error.message : "safe failure; no credentials printed"); process.exitCode = 1; });
