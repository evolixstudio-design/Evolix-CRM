import {NextResponse} from 'next/server';
import {z} from 'zod';
import {PaymentMethod} from '@prisma/client';
import {requireCoFounder} from '@/lib/permissions';
import {prisma} from '@/lib/db/prisma';
import {workflowActor} from '@/lib/services/project-workflow.service';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
export const dynamic='force-dynamic';
const schema=z.object({clientId:z.string().uuid(),method:z.nativeEnum(PaymentMethod),reference:z.string().trim().min(1).max(200),excludeId:z.string().uuid().optional()}).strict();
export async function POST(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);const input=schema.parse(await readBoundedJson(request,2000));const duplicate=await prisma.$transaction(async tx=>{await workflowActor(tx,actor.id,true);return Boolean(await tx.payment.findFirst({where:{clientId:input.clientId,method:input.method,reference:{equals:input.reference,mode:'insensitive'},isArchived:false,isReversed:false,...(input.excludeId?{id:{not:input.excludeId}}:{})},select:{id:true}}))});return NextResponse.json({success:true,data:{duplicate}},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return handleApiError(error);}}
