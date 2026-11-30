import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID, createHmac } from 'node:crypto';

async function main() {
  assert.equal(process.env.EVOLIX_TEST_BRANCH_ID, 'br-noisy-wildflower-azosc1ga');
  const connection = new URL(process.env.DATABASE_URL!);
  const namedHost = ['ep-crimson-smoke-azv4sypr.c-3.ap-southeast-1.aws.neon.tech','ep-crimson-smoke-azv4sypr-pooler.c-3.ap-southeast-1.aws.neon.tech'].includes(connection.hostname);
  assert(namedHost || (process.env.EVOLIX_TEST_RESOLVED_IP === connection.hostname && connection.searchParams.get('options') === 'endpoint=ep-crimson-smoke-azv4sypr'));
  assert.equal(process.env.APP_ENV, 'staging');
  const db = new PrismaClient({ log: [] }); Object.assign(globalThis, { prisma: db });
  const mode = process.argv[2] || 'test';
  try {
    const tables = await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'email_%'`;
    if (mode === 'cleanup') {
      const actors=await db.user.findMany({where:{name:'Synthetic email reviewer',email:{startsWith:'email-browser-',endsWith:'@example.invalid'}},select:{id:true,email:true}});
      let removed=0;
      for(const actor of actors) {
        if(actor.email!==`email-browser-${actor.id}@example.invalid`) continue;
        const leads=await db.lead.findMany({where:{name:'Email acceptance '+actor.id.slice(0,8),email:'recipient@example.invalid'},select:{id:true}});
        await db.$transaction(async tx=>{
          const messages=await tx.emailMessage.findMany({where:{createdById:actor.id},select:{id:true}});
          await tx.emailWebhookEvent.deleteMany({where:{emailMessageId:{in:messages.map(v=>v.id)}}});
          await tx.emailMessage.deleteMany({where:{createdById:actor.id}});
          await tx.leadActivity.deleteMany({where:{OR:[{userId:actor.id},{leadId:{in:leads.map(v=>v.id)}}]}});
          await tx.activityLog.deleteMany({where:{userId:actor.id}});
          await tx.lead.deleteMany({where:{id:{in:leads.map(v=>v.id)}}});
          await tx.user.delete({where:{id:actor.id}});
        },{maxWait:15000,timeout:15000}); removed++;
      }
      console.log(JSON.stringify({removedPriorOwnedBrowserFixtures:removed,isolated:true}));return;
    }
    if (mode === 'inspect') { console.log(JSON.stringify({ emailTables: Number(tables[0].count), isolated: true })); return; }
    if (mode === 'schema') {
      if (Number(tables[0].count) === 8) { console.log('Email tables already present; no schema change'); return; }
      assert.equal(Number(tables[0].count), 0, 'Refuse partial existing email schema');
      const sql = readFileSync('prisma/migrations/20261124000000_add_sendcorex_email_studio/migration.sql', 'utf8');
      const block = sql.indexOf('DO $$');
      const statements = (block < 0 ? sql : sql.slice(0, block)).split(';').map(s => s.trim()).filter(Boolean);
      if (block >= 0) statements.push(sql.slice(block));
      await db.$transaction(async tx => { for (const statement of statements) await tx.$executeRawUnsafe(statement); }, { timeout: 30000 });
      console.log('Existing eight-table email migration applied atomically to guarded synthetic branch only'); return;
    }
    const { SendcorexClient } = await import('../lib/services/email/sendcorex.client');
    const { sendEmailMessage, isLiveSendingActive } = await import('../lib/services/email/email.service');
    const { processSendcorexWebhook, verifySendcorexWebhookSignature } = await import('../lib/services/email/webhook.service');
    const { getDeliverabilityHealthReport } = await import('../lib/services/email/deliverability.service');
    if (mode === 'provider') {
      const response = await fetch('https://g.sendcorex.com/v1/counters', { method: 'POST', headers: { Authorization: process.env.SENDCOREX_API_KEY!, 'Content-Type': 'application/json' }, body: JSON.stringify({ commands: [{ command: 'get_totals' }] }), signal: AbortSignal.timeout(15000), redirect: 'error' });
      const body = await response.json();
      const result = { status: response.status, resultTypes: body.results?.map((v: any) => ({ type: v.type, code: v.code })), code: body.code, sendPerformed: false };
      writeFileSync(process.env.EVOLIX_TEST_OUTPUT + '/provider-readonly.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
      console.log(JSON.stringify(await getDeliverabilityHealthReport())); return;
    }
    if (mode === 'browser') {
      const { createRequire } = await import('node:module');
      const require = createRequire(import.meta.url);
      const { chromium } = require(process.env.EVOLIX_PLAYWRIGHT_MODULE!);
      const bcrypt = await import('bcryptjs');
      const id = randomUUID(), leadId = randomUUID(), password = 'synthetic-'+randomUUID();
      const email = `email-browser-${id}@example.invalid`;
      const name = 'Email acceptance '+id.slice(0,8);
      const base = process.env.EVOLIX_EMAIL_PREVIEW_URL || 'http://127.0.0.1:3101';
      if (base !== 'http://127.0.0.1:3101') {
        const evidence = JSON.parse(readFileSync(process.env.EVOLIX_EMAIL_PREVIEW_METADATA!, 'utf8'));
        assert.equal(evidence.url, base); assert.equal(evidence.production,false);
        assert.equal(evidence.isolationBranch,process.env.EVOLIX_TEST_BRANCH_ID);
      }
      await db.user.create({data:{id,name:'Synthetic email reviewer',email,passwordHash:await bcrypt.hash(password,10),role:'CO_FOUNDER',isActive:true}});
      await db.lead.create({data:{id:leadId,name,email:'recipient@example.invalid',source:'OTHER'}});
      const browser=await chromium.launch({headless:false}); const context=await browser.newContext({viewport:{width:1440,height:1000}});
      const page=await context.newPage(); page.setDefaultTimeout(15000); const errors:string[]=[];page.on('pageerror',(e:Error)=>errors.push(e.message));
      let passed=0;
      const check=(v:unknown,label:string)=>{assert(v,label);passed++;console.log('PASS '+label);};
      try {
        const login=await context.request.post(base+'/api/auth/login',{data:{email,password}});check(login.ok(),'real synthetic account login');
        if (base==='http://127.0.0.1:3101') {const cookie=login.headers()['set-cookie']?.match(/evolix_session=([^;]+)/); assert(cookie); await context.addCookies([{name:'evolix_session',value:cookie[1],url:base,httpOnly:true,secure:false}]);}
        await page.goto(base+'/email'); check(await page.getByText(/Bulk and cold sending are disabled/).isVisible(),'honest bulk-send safeguard banner'); check(await page.getByText(/Inbox setup required: mailbox access/).isVisible(),'honest inbound setup state'); await page.getByRole('button',{name:'Compose Email',exact:true}).last().click();
        await page.getByPlaceholder('prospect@company.com').fill('recipient@example.invalid');
        await page.getByPlaceholder('e.g. Elevating product experience for {{company}}').fill('Synthetic draft');
        await page.getByPlaceholder('Write your email body here. Markdown & line breaks will be converted into clean HTML...').fill('Draft acceptance. No real mail.');
        await page.getByRole('button',{name:'Save draft',exact:true}).click();
        await page.getByText('Saved as draft. No email sent.',{exact:true}).waitFor();check(true,'standalone draft saved with honest feedback');
        for(const width of [390,768,1440]) {await page.setViewportSize({width,height:1000});check(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'email layout '+width);await page.screenshot({path:process.env.EVOLIX_TEST_OUTPUT+`/email-${width}.png`,fullPage:true});}
        await page.goto(base+'/leads'); await page.getByText(name,{exact:true}).click();
        await page.getByRole('button',{name:'Send Email',exact:true}).click();
        await page.getByText('Send Email via Sendcorex',{exact:true}).waitFor();check(true,'CRM lead composer opens');
        await page.getByPlaceholder("e.g. Enhancing your digital experience at {{company}}").fill('Synthetic lead draft');
        await page.getByPlaceholder('Write your email message here...').fill('Synthetic message');
        await page.getByRole('button',{name:'Live Preview',exact:true}).click();check(await page.getByText('Synthetic message',{exact:true}).isVisible(),'lead preview displays content');
        check((await context.request.post(base+'/api/email/send',{headers:{origin:'https://foreign.example'},data:{}})).status()===403,'cross-origin submission rejected');
        check((await context.request.post(base+'/api/webhooks/sendcorex',{data:{event:'delivered'}})).status()===401,'public webhook rejects unsigned request');
        check(errors.length===0,'no browser runtime errors');
        writeFileSync(process.env.EVOLIX_TEST_OUTPUT+'/email-browser-results.json',JSON.stringify({base,passed,errors,realProviderSend:false},null,2));
      } finally {
        await browser.close();await db.emailMessage.deleteMany({where:{createdById:id}});await db.leadActivity.deleteMany({where:{leadId}});await db.lead.deleteMany({where:{id:leadId}});await db.activityLog.deleteMany({where:{userId:id}});await db.user.deleteMany({where:{id}});
      }
      return;
    }
    let checks = 0;
    const check = (condition: unknown, label: string) => { assert(condition, label); checks++; console.log('PASS '+label); };
    const secret = 'synthetic-webhook-secret'; process.env.SENDCOREX_WEBHOOK_SECRET = secret;
    const raw = JSON.stringify({ event: 'delivered', emailId: randomUUID(), timestamp: new Date().toISOString(), data: { recipientEmail: 'recipient@example.invalid' } });
    const signature = (value: string) => 'sha256='+createHmac('sha256', secret).update(value).digest('hex');
    check(verifySendcorexWebhookSignature(raw, signature(raw), secret), 'raw-body signature accepted');
    check(!verifySendcorexWebhookSignature(raw+' ', signature(raw), secret), 'tampering rejected');
    check(!verifySendcorexWebhookSignature(raw, signature(raw)+'ff', secret), 'malformed hex rejected');
    check(!verifySendcorexWebhookSignature(raw, null, secret), 'missing signature rejected');
    check(!verifySendcorexWebhookSignature(raw, signature(raw), ''), 'missing secret fails closed');
    check(!isLiveSendingActive(true), 'client test flag cannot enable sending');
    const fetchOriginal = globalThis.fetch;
    let calls = 0; let requests: any[] = []; let behavior = 'success';
    const providerId = randomUUID();
    globalThis.fetch = async (_url, init) => {
      calls++; requests.push({ body: JSON.parse(String(init?.body)), headers: init?.headers });
      if (behavior === 'network' && calls === 1) throw new TypeError('synthetic network failure');
      if (behavior === 'timeout') { const error = new Error('timeout'); error.name = 'AbortError'; throw error; }
      if (behavior === 'reject') return Response.json({ message: 'must not expose provider content' }, { status: 400 });
      if (behavior === 'auth') return Response.json({}, { status: 401 });
      if (behavior === 'rate' && calls === 1) return Response.json({}, { status: 429 });
      return Response.json(behavior === 'missing-id' ? { success: true } : { success: true, id: providerId });
    };
    const client = new SendcorexClient({ apiKey: 'synthetic-provider-key', maxRetries: 1 });
    const input = { to: 'recipient@example.invalid', subject: 'Synthetic test', html: '<p>Test</p>', idempotencyKey: randomUUID() };
    try {
      await client.sendEmail(input); check(requests[0].body.body === input.html && requests[0].body.from === 'hello@outreach.evolix-studio.in' && requests[0].body.senderName === 'EVOLIX STUDIO' && !('html' in requests[0].body), 'documented provider payload');
      for (const type of ['network','rate']) { behavior=type; calls=0; requests=[]; await client.sendEmail(input); check(calls===2 && requests.every(v => v.headers['Idempotency-Key']===input.idempotencyKey), type+' retries preserve key'); }
      for (const type of ['reject','auth','missing-id','timeout']) { behavior=type; calls=0; await assert.rejects(()=>client.sendEmail(input)); check(true,type+' is not reported as accepted'); }
      await assert.rejects(()=>new SendcorexClient({ apiKey: ' ' }).sendEmail(input)); check(true,'missing key rejected');
      await assert.rejects(()=>client.sendEmail({...input,to:'invalid'})); check(true,'invalid recipient rejected');
      await assert.rejects(()=>new SendcorexClient({ apiKey:'synthetic',fromEmail:'invalid' }).sendEmail(input)); check(true,'invalid sender rejected');
      behavior='success'; requests=[]; calls=0;
      const founderId=randomUUID(), employeeId=randomUUID(), leadId=randomUUID();
      const actor:any={id:founderId,role:'CO_FOUNDER',isActive:true};
      const recipient='recipient@example.invalid'; process.env.SENDCOREX_TEST_RECIPIENTS=recipient;
      const originalTestLimit = process.env.SENDCOREX_TEST_DAILY_LIMIT;
      process.env.SENDCOREX_TEST_DAILY_LIMIT = '5'; // The retained real acceptance email already consumes today's default quota.
      process.env.SENDCOREX_API_KEY='synthetic';
      const ids: string[]=[]; const earlyId=randomUUID();
      try {
        await db.user.createMany({data:[{id:founderId,name:'Synthetic email founder',email:`email-${founderId}@example.invalid`,role:'CO_FOUNDER',isActive:true},{id:employeeId,name:'Synthetic email employee',email:`email-${employeeId}@example.invalid`,role:'EMPLOYEE',isActive:true}]});
        await db.lead.create({data:{id:leadId,name:'Synthetic email lead',email:recipient,source:'OTHER'}});
        const data:any={to:recipient,subject:'Synthetic acceptance',text:'Synthetic message',leadId,idempotencyKey:randomUUID()};
        const draft=await sendEmailMessage(actor,data);ids.push(draft.messageId!);check(draft.status==='DRAFT' && calls===0,'disabled sending saves draft without provider call');
        await assert.rejects(()=>sendEmailMessage({...actor,id:employeeId}, {...data,idempotencyKey:randomUUID()}));check(true,'employee cannot send');
        await assert.rejects(()=>sendEmailMessage(actor,{...data,to:'other@example.invalid',idempotencyKey:randomUUID()}));check(true,'lead recipient mismatch rejected');
        process.env.SENDCOREX_SEND_ENABLED='true';
        await assert.rejects(()=>sendEmailMessage(actor,{...data,to:'other@example.invalid',idempotencyKey:randomUUID()}));check(true,'unapproved recipient rejected');
        await assert.rejects(()=>sendEmailMessage(actor,{...data,isColdOutreach:true,idempotencyKey:randomUUID()}));check(true,'cold outreach blocked');
        const live={...data,idempotencyKey:randomUUID()};
        const pair=await Promise.all([sendEmailMessage(actor,live),sendEmailMessage(actor,live)]);ids.push(pair[0].messageId!);
        check(calls===1 && pair[0].messageId===pair[1].messageId,'concurrent duplicate yields one provider dispatch');
        const sent=await db.emailMessage.findUniqueOrThrow({where:{id:pair[0].messageId}});check(sent.providerMessageId===providerId && sent.status==='QUEUED','actual provider id persisted as QUEUED');
        const event={event:'delivered',emailId:providerId,timestamp:new Date().toISOString(),data:{recipientEmail:recipient}};
        const before=await db.emailWebhookEvent.count();
        check(!(await processSendcorexWebhook(JSON.stringify(event),'sha256=invalid')).success && await db.emailWebhookEvent.count()===before,'invalid webhook writes nothing');
        const unrelated=JSON.stringify({...event,emailId:randomUUID(),data:{recipientEmail:'unrelated@example.invalid'}});
        check((await processSendcorexWebhook(unrelated,signature(unrelated))).ignored && await db.emailWebhookEvent.count()===before,'signed account-wide event for another recipient is ignored without persistence');
        const savedRecipients=process.env.SENDCOREX_TEST_RECIPIENTS;delete process.env.SENDCOREX_TEST_RECIPIENTS;
        check((await processSendcorexWebhook(JSON.stringify(event),signature(JSON.stringify(event)))).ignored && await db.emailWebhookEvent.count()===before,'missing test recipient disables webhook imports');
        process.env.SENDCOREX_TEST_RECIPIENTS=savedRecipients;
        const deliver=JSON.stringify(event);await processSendcorexWebhook(deliver,signature(deliver));
        check((await db.emailMessage.findUniqueOrThrow({where:{id:sent.id}})).status==='DELIVERED','documented delivered event updates matching message');
        check((await processSendcorexWebhook(deliver,signature(deliver))).ignored,'duplicate webhook safely ignored');
        const stale=JSON.stringify({...event,event:'queued',timestamp:new Date(Date.now()-60000).toISOString()});await processSendcorexWebhook(stale,signature(stale));
        check((await db.emailMessage.findUniqueOrThrow({where:{id:sent.id}})).status==='DELIVERED','out-of-order queued cannot regress delivered');
        const activity=await db.leadActivity.findFirst({where:{leadId,metadata:{path:["emailMessageId"],equals:sent.id}}});check((activity?.metadata as any)?.status==='DELIVERED','correct lead activity reflects verified delivery');
        const early=JSON.stringify({...event,emailId:earlyId,timestamp:new Date().toISOString()});
        await processSendcorexWebhook(early,signature(early));
        check((await db.emailWebhookEvent.findFirst({where:{providerMessageId:earlyId}}))?.status==='PENDING','early verified delivery event retained until provider id persistence');
        const earlyMessage=await db.emailMessage.create({data:{idempotencyKey:randomUUID(),providerMessageId:earlyId,toEmail:recipient,fromEmail:'hello@outreach.evolix-studio.in',fromName:'EVOLIX STUDIO',subject:'Synthetic early delivery',htmlBody:'<p>Test</p>',leadId,createdById:founderId,status:'QUEUED'}});
        await processSendcorexWebhook(early,signature(early),true);
        check((await db.emailMessage.findUniqueOrThrow({where:{id:earlyMessage.id}})).status==='DELIVERED','stored verified pending event reconciles to delivered');

        for(const type of ['unsubscribe','bounced']) {const body=JSON.stringify({...event,event:type,timestamp:new Date().toISOString()});await processSendcorexWebhook(body,signature(body));check(Boolean(await db.emailSuppression.findUnique({where:{email:recipient}})),type+' suppresses recipient');}
        await assert.rejects(()=>sendEmailMessage(actor,{...data,idempotencyKey:randomUUID()}));check(true,'suppressed recipient cannot receive more mail');
      } finally {
        if (originalTestLimit === undefined) delete process.env.SENDCOREX_TEST_DAILY_LIMIT; else process.env.SENDCOREX_TEST_DAILY_LIMIT = originalTestLimit;
        process.env.SENDCOREX_SEND_ENABLED='false';
        await db.emailWebhookEvent.deleteMany({where:{providerMessageId:{in:[providerId,earlyId]}}});
        await db.emailMessage.deleteMany({where:{createdById:founderId}});
        await db.emailSuppression.deleteMany({where:{email:recipient}});
        await db.leadActivity.deleteMany({where:{leadId}});await db.lead.deleteMany({where:{id:leadId}});
        await db.user.deleteMany({where:{id:{in:[founderId,employeeId]}}});
      }
    } finally { globalThis.fetch=fetchOriginal; }
    console.log(`Email acceptance: ${checks} assertions passed. Provider mocked; database real and isolated.`);
  } finally { await db.$disconnect(); }
}
main().catch((error)=>{ const key=process.env.SENDCOREX_API_KEY || '__no_key__'; const detail=String(error.message).replaceAll(key,'[REDACTED]').replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[DATABASE_URI]').slice(-1200); console.error(JSON.stringify({name:error.name,code:error.code,detail}));process.exitCode=1; });
