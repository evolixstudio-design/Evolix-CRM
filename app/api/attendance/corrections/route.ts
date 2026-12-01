import {NextResponse} from 'next/server';
import {requireAuth,requireCoFounder} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {requestAttendanceCorrection,reviewAttendanceDay,monthAttendanceEvidence} from '@/lib/services/work-calendar.service';
import {payrollPeriodSchema} from '@/lib/validation/payroll';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{const actor=await requireAuth(undefined,request);const query=new URL(request.url).searchParams;const {month,year}=payrollPeriodSchema.parse({month:Number(query.get('month')),year:Number(query.get('year'))});const data=await monthAttendanceEvidence(month,year,undefined,actor.role==='CO_FOUNDER'?undefined:actor.id);return NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request){try{const actor=await requireAuth(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await requestAttendanceCorrection(actor.id,await readBoundedJson(request,6000))})}catch(e){return handleApiError(e)}}
export async function PATCH(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await reviewAttendanceDay(actor.id,await readBoundedJson(request,6000))})}catch(e){return handleApiError(e)}}
