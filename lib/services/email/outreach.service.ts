import {createHash} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {requireEmailSender} from './access';

export function parseOutreachCsv(csv:string):string[][] {
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false;
 for(let i=0;i<csv.length;i++){
  const c=csv[i];
  if(c==='"'){if(quoted&&csv[i+1]==='"'){field+='"';i++}else if(quoted||field==='')quoted=!quoted;else throw AppError.badRequest('Unexpected quote in CSV.');}
  else if(c===','&&!quoted){row.push(field);field=''}
  else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&csv[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field=''}
  else field+=c;
  if(field.length>10000||row.length>80||rows.length>1001)throw AppError.badRequest('Use at most 1,000 rows, 80 columns and 10,000 characters per cell.');
 }
 if(quoted)throw AppError.badRequest('A CSV quoted field is not closed.');row.push(field);if(row.some(x=>x.trim()))rows.push(row);if(rows.length>1001||row.length>80)throw AppError.badRequest('Use at most 1,000 rows and 80 columns.');return rows;
}
export const outreachImportSchema=z.object({listId:z.string().uuid(),csv:z.string().max(2000000),mapping:z.object({email:z.string().min(1).max(100),name:z.string().max(100).optional(),company:z.string().max(100).optional(),source:z.string().max(100).optional()}).strict(),confirmHash:z.string().regex(/^[a-f0-9]{64}$/).optional()}).strict();
export async function importOutreach(actorId:string,raw:unknown){
 const input=outreachImportSchema.parse(raw);const rows=parseOutreachCsv(input.csv.replace(/^\uFEFF/,''));const headers=rows.shift()?.map(x=>x.trim())||[];
 if(!headers.length||headers.some(header=>!header)||new Set(headers).size!==headers.length)throw AppError.badRequest('CSV headers must be unique and nonempty.');
 for(const column of Object.values(input.mapping))if(column&&!headers.includes(column))throw AppError.badRequest(`Column ${column} was not found.`);
 const get=(row:string[],column?:string)=>column?row[headers.indexOf(column)]?.trim()||'':'';
 return prisma.$transaction(async tx=>{
  await requireEmailSender(tx,actorId,true);if(!await tx.outreachList.findUnique({where:{id:input.listId}}))throw AppError.notFound('List not found.');
  const existing=new Set((await tx.outreachListMember.findMany({where:{listId:input.listId},select:{email:true}})).map(x=>x.email.toLowerCase()));
  const seen=new Set<string>(),errors:{row:number;reason:string}[]=[],valid:{listId:string;email:string;name:string;company:string;source:string}[]=[];let duplicates=0;
  rows.forEach((row,index)=>{const email=get(row,input.mapping.email).toLowerCase();if(row.length!==headers.length||!z.string().email().max(254).safeParse(email).success){if(errors.length<100)errors.push({row:index+2,reason:'Invalid email or column count.'});return}if(seen.has(email)||existing.has(email)){duplicates++;return}seen.add(email);valid.push({listId:input.listId,email,name:get(row,input.mapping.name).slice(0,200),company:get(row,input.mapping.company).slice(0,300),source:get(row,input.mapping.source).slice(0,500)})});
  const previewHash=createHash('sha256').update(JSON.stringify({listId:input.listId,mapping:input.mapping,csv:input.csv})).digest('hex');
  if(input.confirmHash&&input.confirmHash!==previewHash)throw AppError.conflict('CSV or mapping changed. Review the preview again.');
  const invalidRows=rows.length-valid.length-duplicates;
  const suppressions=await tx.emailSuppression.findMany({where:{email:{in:valid.map(item=>item.email),mode:'insensitive'}},select:{email:true,reason:true}});
  const suppressed=new Map(suppressions.map(item=>[item.email.toLowerCase(),item.reason]));
  const created=input.confirmHash?(await tx.outreachListMember.createMany({data:valid,skipDuplicates:true})).count:0;
  if(input.confirmHash)duplicates+=valid.length-created;
  return {previewHash,totalRows:rows.length,validRows:valid.length,duplicates,invalidRows,errors,created,suppressedRows:valid.filter(item=>suppressed.has(item.email)).length,preview:valid.slice(0,20).map(({email,name,company})=>({email,name,company,suppressionReason:suppressed.get(email)||null}))};
 },{timeout:20000});
}
export async function promoteProspect(actorId:string,memberId:string){
 z.string().uuid().parse(memberId);return prisma.$transaction(async tx=>{
  await requireEmailSender(tx,actorId,true);await tx.$queryRaw`SELECT id FROM outreach_list_members WHERE id=${memberId}::uuid FOR UPDATE`;
  const member=await tx.outreachListMember.findUnique({where:{id:memberId}});if(!member)throw AppError.notFound('Prospect not found.');
  if(member.promotedLeadId)return {leadId:member.promotedLeadId};
  const lead=await tx.lead.create({data:{name:member.name||member.email,email:member.email,companyName:member.company,source:'OTHER',assignedToId:actorId,notes:'Explicitly qualified from outreach list '+member.listId}});
  await tx.outreachListMember.update({where:{id:memberId},data:{promotedLeadId:lead.id}});
  // Link only otherwise-unlinked correspondence after this explicit selection; do not merge businesses.
  await tx.emailMessage.updateMany({where:{toEmail:member.email,leadId:null,clientId:null,contactId:null},data:{leadId:lead.id}});
  await tx.leadActivity.create({data:{leadId:lead.id,userId:actorId,type:'EMAIL',content:'Promoted from outreach. Existing unlinked outbound correspondence attached.'}});
  return {leadId:lead.id};
 },{timeout:20000});
}
