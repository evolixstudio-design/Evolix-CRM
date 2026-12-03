import {NextResponse} from 'next/server';
import {z} from 'zod';
import {requireAuth} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {prisma} from '@/lib/db/prisma';
import {requireEmailSender} from '@/lib/services/email/access';
import {renderEmailHtml} from '@/lib/services/email/email.service';
import {handleApiError} from '@/lib/errors';
export const dynamic='force-dynamic';
const input=z.object({to:z.email(),subject:z.string().min(1).max(250),text:z.string().min(1).max(80000),isColdOutreach:z.boolean()}).strict();
export async function POST(request:Request){try{const actor=await requireAuth(undefined,request);assertSameOrigin(request);const body=input.parse(await readBoundedJson(request,220000));await prisma.$transaction(tx=>requireEmailSender(tx,actor.id));return NextResponse.json({success:true,data:{to:body.to,subject:body.subject,html:renderEmailHtml(body)}},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return handleApiError(error);}}
