import {NextResponse} from 'next/server';
import {z} from 'zod';
import {requireCoFounder} from '@/lib/permissions';
import {getMailboxThread} from '@/lib/services/email/mailbox.service';
import {handleApiError} from '@/lib/errors';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
  const actor=await requireCoFounder(undefined,request);
  const id=z.string().uuid().parse(new URL(request.url).searchParams.get('messageId'));
  return NextResponse.json({success:true,data:await getMailboxThread(actor.id,id)},{headers:{'Cache-Control':'private, no-store'}});
}catch(error){return handleApiError(error)}}
