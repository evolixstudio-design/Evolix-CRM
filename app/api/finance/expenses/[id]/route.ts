import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getExpenseById, updateExpense } from "@/lib/services/finance.service";
import { expenseUpdateSchema } from "@/lib/validation/finance";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder();

    const expense = await getExpenseById(user, (await params).id);

    return NextResponse.json({
      success: true,
      data: expense,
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
    const user = await requireCoFounder();

    assertSameOrigin(req);
    const body = await readBoundedJson(req,16000);
    const validation = expenseUpdateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid expense update payload",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateExpense(user, (await params).id, validation.data);

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
