import {NextResponse} from 'next/server';
import {z} from 'zod';
import {requireAuth} from '@/lib/permissions';
import {getCredentialSecretStatus} from '@/lib/services/credential-secret.service';
import {prisma} from '@/lib/db/prisma';
import {handleApiError} from '@/lib/errors';
import {AppError} from '@/lib/errors';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{const actor=await requireAuth(undefined,request);assertSameOrigin(request);const id=z.string().uuid().parse((await params).id);z.object({action:z.literal('COPY_REPORTED')}).strict().parse(await readBoundedJson(request,200));const access=await getCredentialSecretStatus(actor.id,id);if(!access.canReveal)throw AppError.forbidden('An active Operator grant is required.');await prisma.activityLog.create({data:{userId:actor.id,action:'CREDENTIAL_VIEWED',entityType:'CREDENTIAL',entityId:id,metadata:{operation:'CREDENTIAL_SECRET_COPY_REPORTED'}}});return NextResponse.json({success:true},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return handleApiError(error);}}
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const actor=await requireAuth(undefined,request);const id=z.string().uuid().parse((await params).id);await getCredentialSecretStatus(actor.id,id);const data=await prisma.activityLog.findMany({where:{entityId:id,entityType:'CREDENTIAL',...(actor.role==='CO_FOUNDER'?{}:{userId:actor.id})},orderBy:{createdAt:'desc'},take:50,select:{id:true,createdAt:true,action:true,metadata:true,user:{select:{name:true}}}});return NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
