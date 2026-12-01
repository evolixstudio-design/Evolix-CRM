import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { searchRecords } from '@/lib/services/search.service';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const actor = await requireAuth(undefined, request);
    return NextResponse.json({ success: true, data: await searchRecords(actor.id, Object.fromEntries(new URL(request.url).searchParams)) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return handleApiError(error); }
}
