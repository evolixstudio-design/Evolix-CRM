import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/db/prisma';
import {connectMailbox,getMailboxThread} from '../lib/services/email/mailbox.service';
import {sendEmailMessage} from '../lib/services/email/email.service';
import {sendcorexClient} from '../lib/services/email/sendcorex.client';
import type {AuthUser} from '../types';

async function main(){
  assert.equal(process.env.APP_ENV,'staging');assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
  const id=randomUUID(),box=`mailbox-${id}@example.invalid`,from=`correspondent-${id}@example.invalid`;
  const actor:AuthUser={id,email:`mailbox-founder-${id}@example.invalid`,name:'Synthetic mailbox reply founder',role:'CO_FOUNDER',isActive:true,avatarUrl:null};
  const fetchOriginal=globalThis.fetch,identityOriginal=sendcorexClient.getSenderIdentity;
  const envOriginal={APP_ENV:process.env.APP_ENV,SENDCOREX_FROM_EMAIL:process.env.SENDCOREX_FROM_EMAIL,SENDCOREX_INBOX_ENABLED:process.env.SENDCOREX_INBOX_ENABLED,SENDCOREX_SEND_ENABLED:process.env.SENDCOREX_SEND_ENABLED,SENDCOREX_TRANSACTIONAL_ENABLED:process.env.SENDCOREX_TRANSACTIONAL_ENABLED};
  let submits=0,unknown=false;
  try{
    await prisma.user.create({data:{id,email:actor.email,name:actor.name,role:'CO_FOUNDER',passwordHash:'unusable-synthetic-hash'}});
    assert.equal(await prisma.emailMailbox.count({where:{email:box}}),0);
    globalThis.fetch=async(url,options)=>{
      assert.equal(String(url),'https://g.sendcorex.com/v1','No network fallback is allowed.');
      const request=JSON.parse(String(options?.body));const command=request.commands[0];let data:unknown;
      if(command.command==='whoami')data={mailbox:{email:box},token:{expires_at:null}};
      else if(command.command==='reply'){submits++;assert.equal(command.args.id,'synthetic-original-'+id);assert.ok(command.args.html.includes('Synthetic reply'));if(unknown)throw new Error('Synthetic lost mailbox acknowledgement');data={message_uid:'synthetic-reply-'+id,thread_id:'synthetic-thread-'+id,message_id:'<reply-'+id+'>',queued:true}}
      else if(command.command==='get_thread')data={messages:[{message_uid:'synthetic-original-'+id,message_id:'<original-'+id+'>',from_email:from,subject:'Synthetic conversation',received_at:new Date().toISOString(),direction:'inbound',body:{text:'Synthetic original message'}}]};
      else throw new Error('Unexpected mailbox command');
      return new Response(JSON.stringify({type:'SUCCESS',results:[{type:'SUCCESS',data}]}),{status:200});
    };
    process.env.APP_ENV='production';process.env.SENDCOREX_FROM_EMAIL=box;process.env.SENDCOREX_INBOX_ENABLED='true';process.env.SENDCOREX_SEND_ENABLED='true';process.env.SENDCOREX_TRANSACTIONAL_ENABLED='true';
    sendcorexClient.getSenderIdentity=()=>({email:box,name:'Synthetic sender',replyTo:box});
    await connectMailbox({accessToken:'synthetic-permanent-token-never-for-network'});
    const mailbox=await prisma.emailMailbox.findUniqueOrThrow({where:{email:box}});
    assert.ok(!JSON.stringify(mailbox.encryptedTokens).includes('synthetic-permanent-token'));
    const original=await prisma.emailInboxMessage.create({data:{mailboxId:mailbox.id,providerUid:'synthetic-original-'+id,providerThreadId:'synthetic-thread-'+id,internetMessageId:'<original-'+id+'>',fromEmail:from,fromName:'Synthetic correspondent',subject:'Synthetic conversation',textBody:'Original message',receivedAt:new Date()}});
    const input={to:from,subject:'Re: Synthetic conversation',text:'Synthetic reply',replyToInboxId:original.id,isColdOutreach:false,isTest:false,saveDraft:false,idempotencyKey:randomUUID()};
    await assert.rejects(()=>sendEmailMessage(actor,{...input,to:'wrong@example.invalid'}));
    const [first,duplicate]=await Promise.all([sendEmailMessage(actor,input),sendEmailMessage(actor,input)]);assert.equal(first.messageId,duplicate.messageId);assert.equal(submits,1);
    const saved=await prisma.emailMessage.findUniqueOrThrow({where:{id:first.messageId}});assert.equal(saved.providerThreadId,'synthetic-thread-'+id);assert.equal(saved.providerMessageId,'mailbox:synthetic-reply-'+id);
    assert.equal((await getMailboxThread(id,original.id))[0].textBody,'Synthetic original message');
    unknown=true;const uncertain={...input,idempotencyKey:randomUUID(),text:'Synthetic reply with uncertain result'};await assert.rejects(()=>sendEmailMessage(actor,uncertain));assert.equal(submits,2);assert.equal((await sendEmailMessage(actor,uncertain)).status,'RETRYING');assert.equal(submits,2,'An uncertain native reply must never be replayed automatically.');
    console.log('PASS native mailbox reply, same conversation identifiers, encrypted mailbox token, recipient validation, concurrent retry deduplication, conversation reading and no replay after uncertain acknowledgement. No real sends.');
  }finally{
    globalThis.fetch=fetchOriginal;sendcorexClient.getSenderIdentity=identityOriginal;
    for(const [key,value] of Object.entries(envOriginal)){if(value===undefined)delete process.env[key];else process.env[key]=value}
    await prisma.emailMessage.deleteMany({where:{createdById:id}});await prisma.emailInboxMessage.deleteMany({where:{mailbox:{email:box}}});await prisma.emailMailbox.deleteMany({where:{email:box}});await prisma.user.deleteMany({where:{id}});await prisma.$disconnect();
  }
}
main().catch(e=>{console.error('Mailbox reply regression failed: '+String(e?.message||e).slice(0,900));process.exitCode=1});
