import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {requireCoFounder} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {requestPayrollAdjustment,reviewPayrollAdjustment} from '@/lib/services/payroll-adjustment.service';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{await requireCoFounder(undefined,request);return NextResponse.json({success:true,data:await prisma.payrollAdjustment.findMany({orderBy:{createdAt:'desc'},take:100,include:{user:{select:{name:true}},sourcePayslip:{select:{payrollRun:{select:{month:true,year:true}}}}}})},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await requestPayrollAdjustment(actor.id,await readBoundedJson(request,6000))})}catch(e){return handleApiError(e)}}
export async function PATCH(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);const input=z.object({id:z.string().uuid(),approve:z.boolean()}).strict().parse(await readBoundedJson(request,1000));return NextResponse.json({success:true,data:await reviewPayrollAdjustment(actor.id,input.id,input.approve)})}catch(e){return handleApiError(e)}}
