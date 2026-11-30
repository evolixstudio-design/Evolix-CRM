import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

async function main() {
  let accesses = 0;
  Object.assign(globalThis, { prisma: { $transaction: async () => { accesses++; throw new Error('EXPECTED_DATABASE_BOUNDARY'); } } });
  const { processSendcorexWebhook } = await import('../lib/services/email/webhook.service');
  const secret = 'synthetic-boundary-secret-no-provider-access';
  process.env.SENDCOREX_WEBHOOK_SECRET = secret;
  process.env.SENDCOREX_TEST_RECIPIENTS = 'approved@example.invalid';
  const payload = (recipient: string) => JSON.stringify({event:'delivered',emailId:randomUUID(),timestamp:new Date().toISOString(),data:{recipientEmail:recipient}});
  const sign = (body: string) => 'sha256='+createHmac('sha256',secret).update(body).digest('hex');
  let checks = 0;
  const check = (value: unknown, label: string) => { assert(value, label); checks++; console.log('PASS '+label); };
  const other = payload('unrelated@example.invalid');
  check((await processSendcorexWebhook(other,sign(other))).ignored, 'unrelated signed account event is acknowledged and ignored');
  check(accesses===0,'unrelated event cannot read or write the database');
  check(!(await processSendcorexWebhook(other,null)).success && accesses===0,'signature validation remains mandatory');
  const own = payload('approved@example.invalid');
  delete process.env.SENDCOREX_TEST_RECIPIENTS;
  check((await processSendcorexWebhook(own,sign(own))).ignored && accesses===0,'missing allowlist disables imports');
  process.env.SENDCOREX_TEST_RECIPIENTS='approved@example.invalid,second@example.invalid';
  check((await processSendcorexWebhook(own,sign(own))).ignored && accesses===0,'multiple-recipient configuration disables imports');
  process.env.SENDCOREX_TEST_RECIPIENTS=' Approved@Example.Invalid ';
  await assert.rejects(()=>processSendcorexWebhook(own,sign(own)), /EXPECTED_DATABASE_BOUNDARY/);
  check(accesses===1,'normalized approved recipient reaches the normal transactional handler');
  console.log(`Webhook recipient boundary: ${checks} assertions passed; no database or provider access.`);
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
