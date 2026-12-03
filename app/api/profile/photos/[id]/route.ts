import {requireAuth} from '@/lib/permissions';
import {getProfilePhotoContent} from '@/lib/services/profile-photo.service';
import {handleApiError} from '@/lib/errors';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
 const actor=await requireAuth(undefined,request);
 const data=await getProfilePhotoContent(actor.id,(await params).id,new URL(request.url).searchParams.get('v'));
 return new Response(new Uint8Array(data),{headers:{'Content-Type':'image/png','Content-Length':String(data.length),'Content-Disposition':'inline; filename="profile-photo.png"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
}catch(error){return handleApiError(error)}}
