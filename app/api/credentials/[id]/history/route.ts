import {NextResponse} from 'next/server';
import {z} from 'zod';
import {requireAuth} from '@/lib/permissions';
import {getCredentialSecretStatus} from '@/lib/services/credential-secret.service';
import {prisma} from '@/lib/db/prisma';
import {handleApiError} from '@/lib/errors';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const actor=await requireAuth(undefined,request);const id=z.string().uuid().parse((await params).id);await getCredentialSecretStatus(actor.id,id);const data=await prisma.activityLog.findMany({where:{entityId:id,entityType:'CREDENTIAL',...(actor.role==='CO_FOUNDER'?{}:{userId:actor.id})},orderBy:{createdAt:'desc'},take:50,select:{id:true,createdAt:true,action:true,metadata:true,user:{select:{name:true}}}});return NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
