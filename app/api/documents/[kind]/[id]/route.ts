import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCoFounder } from '@/lib/permissions';
import { handleApiError } from '@/lib/errors';
import { getCommercialDocument } from '@/lib/services/commercial-document.service';

export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: {params: Promise<{kind: string; id: string}>}) {
  try {
    const user = await requireCoFounder(undefined, request);
    const params = z.object({kind: z.enum(['quotation', 'invoice']), id: z.string().uuid()}).parse(await context.params);
    return NextResponse.json({success: true, data: await getCommercialDocument(user.id, params.kind, params.id)}, {headers: {'Cache-Control': 'private, no-store'}});
  } catch (error) { return handleApiError(error); }
}
