import { NextResponse } from 'next/server';
import { requireAuth, requireCoFounder } from '@/lib/permissions';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { handleApiError } from '@/lib/errors';
import { getProjectWorkflow, applyWorkflowAction } from '@/lib/services/project-workflow.service';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 try{const actor=await requireAuth(undefined,request);const {id}=await params;return NextResponse.json({success:true,data:await getProjectWorkflow(actor.id,id)},{headers:{'Cache-Control':'private, no-store'}})}catch(error){return handleApiError(error)}
}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
 try{const actor=await requireCoFounder(undefined,request);assertSameOrigin(request);const {id}=await params;return NextResponse.json({success:true,data:await applyWorkflowAction(actor.id,id,await readBoundedJson(request,16000))},{headers:{'Cache-Control':'private, no-store'}})}catch(error){return handleApiError(error)}
}
