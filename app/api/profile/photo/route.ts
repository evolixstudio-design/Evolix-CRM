import {NextResponse} from 'next/server';
import {requireAuth} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError} from '@/lib/errors';
import {setOwnProfilePhoto,removeOwnProfilePhoto} from '@/lib/services/profile-photo.service';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){try{const actor=await requireAuth(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await setOwnProfilePhoto(actor.id,await readBoundedJson(request,450000))},{headers})}catch(error){return handleApiError(error)}}
export async function DELETE(request:Request){try{const actor=await requireAuth(undefined,request);assertSameOrigin(request);return NextResponse.json({success:true,data:await removeOwnProfilePhoto(actor.id)},{headers})}catch(error){return handleApiError(error)}}
