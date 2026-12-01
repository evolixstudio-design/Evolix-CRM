import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {requireCoFounder} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {importOutreach,promoteProspect} from '@/lib/services/email/outreach.service';
import {requireEmailSender} from '@/lib/services/email/access';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{await requireCoFounder(undefined,request);const listId=new URL(request.url).searchParams.get('listId');const cursor=new URL(request.url).searchParams.get('cursor');if(listId)z.string().uuid().parse(listId);if(cursor)z.string().uuid().parse(cursor);return NextResponse.json({success:true,data:listId?await prisma.outreachListMember.findMany({where:{listId},orderBy:{id:'asc'},take:51,...(cursor?{cursor:{id:cursor},skip:1}:{})}):await prisma.outreachList.findMany({orderBy:{createdAt:'desc'},take:100,include:{_count:{select:{members:true}}}})},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);const raw=await readBoundedJson(request,2200000);const action=z.object({action:z.enum(['CREATE_LIST','IMPORT','PROMOTE'])}).passthrough().parse(raw);let data;
if(action.action==='IMPORT'){const {action:_,...input}=action;data=await importOutreach(actor.id,input)}
else if(action.action==='PROMOTE'){const {memberId}=z.object({memberId:z.string().uuid()}).parse(raw);data=await promoteProspect(actor.id,memberId)}
else{const {name}=z.object({name:z.string().trim().min(1).max(200)}).parse(raw);data=await prisma.$transaction(async tx=>{await requireEmailSender(tx,actor.id,true);return tx.outreachList.create({data:{name,createdById:actor.id}})})}
return NextResponse.json({success:true,data})}catch(e){return handleApiError(e)}}
