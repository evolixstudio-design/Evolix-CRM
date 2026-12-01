import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/db/prisma';
import { createCrmLead, updateCrmLead } from '../lib/services/crm.service';
import { crmLeadCreateSchema, crmLeadUpdateSchema } from '../lib/validation/crm';

async function main() {
  assert.equal(process.env.APP_ENV,'staging');
  assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');
  assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
  const owner=randomUUID(), staff=randomUUID(), ids:string[]=[];
  try {
    await prisma.user.createMany({data:[{id:owner,name:'Connected test founder',email:`connected-${owner}@example.invalid`,passwordHash:'unusable-test-hash',role:'CO_FOUNDER'},{id:staff,name:'Connected test employee',email:`connected-${staff}@example.invalid`,passwordHash:'unusable-test-hash',role:'EMPLOYEE'}]});
    const saved=await createCrmLead(crmLeadCreateSchema.parse({email:`connected-${randomUUID()}@example.invalid`,assignedToId:owner,companyName:'Synthetic business'}),owner);ids.push(saved.lead.id);
    assert.equal(saved.lead.phone,null); assert.equal(saved.lead.campaignId,null); assert.ok(saved.lead.email);
    await updateCrmLead(saved.lead.id,crmLeadUpdateSchema.parse({email:'UPDATED@example.invalid'}),owner);
    const updated=await prisma.lead.findUniqueOrThrow({where:{id:saved.lead.id}});
    assert.equal(updated.email,'updated@example.invalid');assert.equal(updated.companyName,'Synthetic business');
    await assert.rejects(()=>updateCrmLead(updated.id,{email:null},owner));
    await assert.rejects(()=>updateCrmLead(updated.id,{email:'staff@example.invalid'},staff));
    await prisma.user.update({where:{id:owner},data:{isActive:false}});
    await assert.rejects(()=>createCrmLead({email:'revoked@example.invalid'},owner));
    console.log('PASS email-only creation, optional campaign, persisted contact editing, non-destructive partial updates, last-contact protection and fresh actor authorization');
  } finally {
    await prisma.notification.deleteMany({where:{userId:{in:[owner,staff]}}});
    await prisma.leadActivity.deleteMany({where:{leadId:{in:ids}}});
    await prisma.lead.deleteMany({where:{id:{in:ids}}});
    await prisma.activityLog.deleteMany({where:{userId:{in:[owner,staff]}}});
    await prisma.user.deleteMany({where:{id:{in:[owner,staff]}}});await prisma.$disconnect();
  }
}
main().catch(()=>{console.error('Connected lead regression failed; no fixture/credential values emitted.');process.exitCode=1});
