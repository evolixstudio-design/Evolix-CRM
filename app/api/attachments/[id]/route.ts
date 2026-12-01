import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { deleteAttachment,getAttachmentContent } from "@/lib/services/attachment.service";
import {noteAttachmentCreateSchema} from '@/lib/validation/attachment';
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
  try {
    const user=await requireAuth(undefined,req);
    const attachment=await getAttachmentContent(user,(await params).id);
    const valid=noteAttachmentCreateSchema.parse(attachment);
    if(!valid.fileUrl.startsWith('data:'))return NextResponse.redirect(valid.fileUrl,{status:307,headers:{'Cache-Control':'private, no-store'}});
    const comma=valid.fileUrl.indexOf(','),mime=valid.fileUrl.slice(5,valid.fileUrl.indexOf(';'));
    return new NextResponse(new Uint8Array(Buffer.from(valid.fileUrl.slice(comma+1),'base64')),{headers:{'Content-Type':mime,'Content-Disposition':`${mime.startsWith('image/')?'inline':'attachment'}; filename="${encodeURIComponent(valid.fileName)}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }catch(error){return handleApiError(error)}
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(undefined, req);
    assertSameOrigin(req);

    const result = await deleteAttachment(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
