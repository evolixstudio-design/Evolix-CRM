import { NextResponse } from 'next/server';
import { requireCoFounder } from '@/lib/permissions';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { handleApiError } from '@/lib/errors';
import { createQuotation } from '@/lib/services/quotation.service';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{const user=await requireCoFounder(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await createQuotation(user,await readBoundedJson(request,220000),(await params).id)},{status:201})}catch(e){return handleApiError(e)}}
