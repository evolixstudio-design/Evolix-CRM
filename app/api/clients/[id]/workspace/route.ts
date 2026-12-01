import {NextResponse} from 'next/server';
import {requireAuth} from '@/lib/permissions';
import {clientWorkspace} from '@/lib/services/agency-workspace.service';
import {handleApiError} from '@/lib/errors';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const user=await requireAuth(undefined,request);return NextResponse.json({success:true,data:await clientWorkspace(user.id,(await params).id)},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
