import { NextResponse } from 'next/server';
import { requireCoFounder } from '@/lib/permissions';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { handleApiError } from '@/lib/errors';
import { issueClientLink,revokeClientLink } from '@/lib/services/client-action.service';
import { z } from 'zod';
import {prisma} from '@/lib/db/prisma';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{await requireCoFounder(undefined,request);const query=z.object({projectId:z.string().uuid().optional(),quotationId:z.string().uuid().optional()}).refine(x=>Boolean(x.projectId||x.quotationId)).parse(Object.fromEntries(new URL(request.url).searchParams));return NextResponse.json({success:true,data:await prisma.clientActionLink.findMany({where:query,orderBy:{createdAt:'desc'},take:50,select:{id:true,kind:true,expiresAt:true,revokedAt:true,consumedAt:true,createdAt:true}})},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function POST(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await issueClientLink(actor.id,await readBoundedJson(request,4000))},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function DELETE(request:Request){try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);const {id}=z.object({id:z.string().uuid()}).strict().parse(await readBoundedJson(request,1000));return NextResponse.json({success:true,data:await revokeClientLink(actor.id,id)},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
