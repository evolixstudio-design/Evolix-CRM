import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {requireCoFounder} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {saveCalendarVersion,saveCalendarException} from '@/lib/services/work-calendar.service';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{await requireCoFounder(undefined,request);const [versions,exceptions]=await Promise.all([prisma.workCalendarVersion.findMany({orderBy:{effectiveFrom:'desc'},take:50}),prisma.workCalendarException.findMany({orderBy:{date:'desc'},take:200})]);return NextResponse.json({success:true,data:{versions,exceptions}},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);const raw=z.object({action:z.enum(['VERSION','EXCEPTION'])}).passthrough().parse(await readBoundedJson(request,6000));const {action,...input}=raw;const data=action==='VERSION'?await saveCalendarVersion(actor.id,input):await saveCalendarException(actor.id,input);return NextResponse.json({success:true,data})}catch(e){return handleApiError(e)}}
