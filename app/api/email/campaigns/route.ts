import {NextResponse} from 'next/server';
import {requireCoFounder} from '@/lib/permissions';
import {prisma} from '@/lib/db/prisma';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {createOutreachCampaign} from '@/lib/services/email/campaign.service';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{await requireCoFounder(undefined,request);return NextResponse.json({success:true,data:await prisma.emailCampaign.findMany({take:50,orderBy:{createdAt:'desc'},select:{id:true,name:true,subject:true,status:true,approvedAt:true,scheduledAt:true,totalRecipients:true,lastRecoveryAt:true,createdAt:true}})},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request){try{const user=await requireCoFounder(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await createOutreachCampaign(user.id,await readBoundedJson(request,220000))},{status:201})}catch(e){return handleApiError(e)}}
