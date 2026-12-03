import { NextResponse } from 'next/server';
import { requireCoFounder } from '@/lib/permissions';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { handleApiError } from '@/lib/errors';
import { createQuotation } from '@/lib/services/quotation.service';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {z} from 'zod';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
 await requireCoFounder(undefined,request);const id=z.string().uuid().parse((await params).id);
 const quote=await prisma.quotation.findFirst({where:{id,isArchived:false,isReversed:false},select:{id:true,parentQuotationId:true}});
 if(!quote)throw AppError.notFound('Quotation not found.');const family=quote.parentQuotationId||quote.id;
 const versions=await prisma.quotation.findMany({where:{OR:[{id:family},{parentQuotationId:family}],isArchived:false,isReversed:false},orderBy:{revisionNumber:'desc'},take:50,select:{id:true,quotationNumber:true,revisionNumber:true,status:true,validUntil:true,scopeSnapshot:{select:{acceptedAt:true}},createdAt:true}});
 return NextResponse.json({success:true,data:versions.map(({scopeSnapshot,...version})=>({...version,acceptedAt:scopeSnapshot?.acceptedAt||null}))},{headers:{'Cache-Control':'private, no-store'}});
}catch(e){return handleApiError(e)}}
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{const user=await requireCoFounder(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await createQuotation(user,await readBoundedJson(request,220000),(await params).id)},{status:201})}catch(e){return handleApiError(e)}}
