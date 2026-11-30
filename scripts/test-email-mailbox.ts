import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

async function main() {
  const { mailboxCommand, refreshMailboxTokens, MailboxProviderError, mailboxMessageSchema } = await import("../lib/services/email/mailbox.client");
  const original = globalThis.fetch;
  let calls = 0;
  const respond = (body: unknown, status = 200) => { globalThis.fetch = async (input, options) => {
    calls++;
    assert(String(input).startsWith("https://g.sendcorex.com/v1"));
    assert.equal(options?.redirect, "error");
    assert(options?.signal);
    return Response.json(body, { status });
  }; };
  try {
    respond({ type: "SUCCESS", results: [{ type: "SUCCESS", command: "whoami", data: { mailbox: { email: "hello@example.invalid" } } }] });
    assert.deepEqual(await mailboxCommand("fixture-access", "whoami"), { mailbox: { email: "hello@example.invalid" } });
    respond({ type: "ERROR", code: "TOKEN_EXPIRED", message: "never expose provider material" }, 401);
    await assert.rejects(() => mailboxCommand("fixture-access", "whoami"), (error: unknown) => error instanceof MailboxProviderError && error.code === "TOKEN_EXPIRED" && !error.message.includes("provider material"));
    respond({ type: "SUCCESS", results: [{ type: "ERROR", code: "INVALID_ARGS", message: "private" }] });
    await assert.rejects(() => mailboxCommand("fixture-access", "list_messages"), /Mailbox request failed/);
    respond({ type: "SUCCESS", data: { token: "new-access-token-fixture", refresh_token: "new-refresh-token-fixture", expires_at: "2026-12-01T01:00:00Z", refresh_expires_at: "2026-12-15T01:00:00Z" } });
    assert.equal((await refreshMailboxTokens("old-refresh-fixture")).refresh_token, "new-refresh-token-fixture");
    respond({ type: "SUCCESS", data: { token: "missing-rotation" } });
    await assert.rejects(() => refreshMailboxTokens("fixture"));
    assert(!mailboxMessageSchema.safeParse({ message_uid: "x", from_email: "invalid" }).success);
    assert(mailboxMessageSchema.safeParse({ message_uid: "x", thread_id: "thread", from_email: "person@example.invalid", subject: "Test", received_at: "2026-11-30T12:00:00Z", to: [{ email: "hello@example.invalid" }], body: { text: "<script>text must remain inert</script>", html: "<script>alert(1)</script>" } }).success);
    const { encryptCredentialSecret, decryptCredentialSecret } = await import("../lib/security/credential-encryption");
    const key = randomBytes(32);
    const sealed = encryptCredentialSecret("fixture-token", "mailbox-fixture", key, "v1");
    assert(!JSON.stringify(sealed).includes("fixture-token"));
    assert.equal(decryptCredentialSecret(sealed, "mailbox-fixture", key), "fixture-token");
    assert.throws(() => decryptCredentialSecret(sealed, "different-mailbox", key));
    key.fill(0);
    console.log(`PASS 10 mailbox boundary/contract/encryption assertions; ${calls} mocked requests, zero provider/database access`);
  } finally { globalThis.fetch = original; }
}
main().catch(() => { console.error("Mailbox regression failed; no credentials printed"); process.exitCode = 1; });
