import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getInvoiceById, updateInvoiceStatus, deleteInvoice,updateInvoiceDraft } from "@/lib/services/invoice.service";
import { invoiceStatusUpdateSchema } from "@/lib/validation/invoice";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder(undefined,req);
    const invoice = await getInvoiceById(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: invoice,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder(undefined,req);
    assertSameOrigin(req);
    const body = await readBoundedJson(req,220000) as Record<string,unknown>;
    if(body.action==='SAVE_DRAFT')return NextResponse.json({success:true,data:await updateInvoiceDraft(user,(await params).id,body)});

    if (body.status) {
      const validation = invoiceStatusUpdateSchema.safeParse(body);
      if (!validation.success) {
        throw AppError.unprocessableEntity(
          "Invalid status update",
          validation.error.flatten().fieldErrors as Record<string, string[]>
        );
      }
      const updated = await updateInvoiceStatus(user, (await params).id, validation.data.status);
      return NextResponse.json({
        success: true,
        data: updated,
      });
    }

    throw AppError.unprocessableEntity("No valid update fields provided.");
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder(undefined,req);
    assertSameOrigin(req);
    const result = await deleteInvoice(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
