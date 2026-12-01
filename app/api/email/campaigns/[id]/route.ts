import {NextResponse} from 'next/server';
import {z} from 'zod';
import {requireCoFounder} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {getCampaign,previewCampaign,approveCampaign,changeCampaign,checkCampaign} from '@/lib/services/email/campaign.service';
export const dynamic='force-dynamic';export const maxDuration=60;
const input=z.discriminatedUnion('action',[z.object({action:z.literal('PREVIEW')}),z.object({action:z.literal('APPROVE'),hash:z.string().regex(/^[a-f0-9]{64}$/)}),z.object({action:z.enum(['LAUNCH','PAUSE','CANCEL','RESUME','CHECK'])})]);
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const user=await requireCoFounder(undefined,request);const id=z.string().uuid().parse((await params).id);return NextResponse.json({success:true,data:await getCampaign(user.id,id,new URL(request.url).searchParams.get('cursor')||undefined)},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{const user=await requireCoFounder(undefined,request);assertSameOrigin(request);const id=z.string().uuid().parse((await params).id);const body=input.parse(await readBoundedJson(request,2000));let data;if(body.action==='PREVIEW')data=await previewCampaign(user.id,id);else if(body.action==='APPROVE')data=await approveCampaign(user.id,id,body.hash);else if(body.action==='CHECK')data=await checkCampaign(user.id,id);else data=await changeCampaign(user.id,id,body.action);return NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
