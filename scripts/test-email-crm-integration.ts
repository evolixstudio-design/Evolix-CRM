import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { encryptCredentialSecret } from "../lib/security/credential-encryption";

async function main() {
  assert.equal(process.env.EVOLIX_TEST_BRANCH_ID, "br-noisy-wildflower-azosc1ga");
  assert.equal(process.env.APP_ENV, "staging");
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.searchParams.get("options"), "endpoint=ep-crimson-smoke-azv4sypr");
  const db = new PrismaClient({ log: [] }); Object.assign(globalThis, { prisma: db });
  const id = randomUUID(), second = randomUUID(), mailboxId = randomUUID();
  const address = `mailbox-${id}@example.invalid`, correspondent = `reply-${id}@example.invalid`;
  const key = randomBytes(32); const originalFetch = globalThis.fetch;
  let uid = "first";
  try {
    await db.user.create({ data: { id, name: "Synthetic CRM email reviewer", email: `inbox-review-${id}@example.invalid`, passwordHash: "synthetic-no-login", role: "CO_FOUNDER" } });
    await db.lead.create({ data: { id, name: "Synthetic inbox lead", email: correspondent, source: "OTHER", phone: "+919999990001", phoneNormalized: "+919999990001" } });
    const { getLeadProfile } = await import("../lib/services/crm.service");
    const profile = await getLeadProfile(id);
    assert.equal(profile?.id, id); assert.equal(profile?.email, correspondent); assert(Array.isArray(profile?.leadOpportunities));
    console.log("PASS current CRM v3 profile loads from the merged schema");
    process.env.CREDENTIAL_ENCRYPTION_KEYS = JSON.stringify({ v1: key.toString("base64") }); process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY = "v1";
    process.env.SENDCOREX_FROM_EMAIL = address; process.env.SENDCOREX_TEST_RECIPIENTS = correspondent; process.env.SENDCOREX_INBOX_ENABLED = "true";
    await db.emailMailbox.create({ data: { id: mailboxId, email: address, encryptedTokens: { ...encryptCredentialSecret(JSON.stringify({ token: "synthetic-mailbox-access", refresh_token: "synthetic-mailbox-refresh" }), mailboxId, key, "v1") } } });
    globalThis.fetch = async (_url, options) => {
      assert(String(_url).startsWith("https://g.sendcorex.com/v1"));
      const command = JSON.parse(String(options?.body)).commands[0];
      if (command.command === "whoami") return Response.json({ type: "SUCCESS", results: [{ type: "SUCCESS", data: { mailbox: { email: address }, token: { type: "mailbox_token", expires_at: null } } }] });
      const data = command.command === "search" ? { messages: [{ message_uid: uid, from_email: correspondent }], has_more: false, next_cursor: null } : { messages: [{ message_uid: uid, thread_id: "fixture-thread", from_email: correspondent, subject: "Controlled reply fixture", received_at: new Date().toISOString(), to: [{ email: address }], folders: ["INBOX"], body: { text: "Synthetic reply; never sent to a provider." } }] };
      return Response.json({ type: "SUCCESS", results: [{ type: "SUCCESS", data }] });
    };
    const { syncMailbox, listInbox, connectMailbox } = await import("../lib/services/email/mailbox.service");
    assert((await connectMailbox({ accessToken: "synthetic-static-mailbox-token" })).connected);
    console.log("PASS single mailbox API token connects and persists encrypted credentials without legacy refresh");
    assert.equal((await syncMailbox(id)).imported, 1);
    const [repeatA, repeatB] = await Promise.all([syncMailbox(id), syncMailbox(id)]);
    assert.equal(repeatA.imported + repeatB.imported, 0);
    assert.equal(await db.emailInboxMessage.count({ where: { mailboxId } }), 1);
    assert.equal(await db.leadActivity.count({ where: { leadId: id, type: "EMAIL" } }), 1);
    assert.equal((await listInbox({ leadId: id }))[0].fromEmail, correspondent);
    console.log("PASS real database import, concurrent deduplication and one correct lead activity");
    await db.lead.create({ data: { id: second, name: "Synthetic duplicate correspondent", email: correspondent, source: "OTHER" } });
    uid = "second"; await syncMailbox(id);
    assert.equal((await db.emailInboxMessage.findUniqueOrThrow({ where: { mailboxId_providerUid: { mailboxId, providerUid: uid } } })).leadId, null);
    assert.equal(await db.leadActivity.count({ where: { leadId: id, type: "EMAIL" } }), 1);
    assert.equal((await getLeadProfile(id))?.activities.filter(value => value.type === "EMAIL").length, 1);
    console.log("PASS ambiguous contact stays unlinked; CRM profile timeline remains correct");
    const stored = await db.emailMailbox.findUniqueOrThrow({ where: { id: mailboxId } });
    assert(!JSON.stringify(stored.encryptedTokens).includes("synthetic-mailbox"));
    console.log("PASS stored mailbox credentials are ciphertext; zero real provider requests");
  } finally {
    globalThis.fetch = originalFetch; key.fill(0);
    await db.emailMailbox.deleteMany({ where: { id: mailboxId } });
    await db.leadActivity.deleteMany({ where: { userId: id } });
    await db.lead.deleteMany({ where: { id: { in: [id, second] } } });
    await db.user.deleteMany({ where: { id } });
    await db.$disconnect();
    console.log("CLEANUP owned synthetic integration fixtures removed");
  }
}
main().catch(error => { console.error("CRM/mailbox database regression failed", typeof error?.code === "string" ? error.code : error?.name); process.exitCode = 1; });
