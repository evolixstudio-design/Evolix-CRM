import { NextResponse } from 'next/server';
import {z} from 'zod';
import { requireAttendanceEditor } from '@/lib/permissions';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { handleApiError } from '@/lib/errors';
import { correctAttendanceTimeline } from '@/lib/services/attendance-correction.service';
export const dynamic = 'force-dynamic';
export async function PATCH(request: Request, { params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    try {
        const actor = await requireAttendanceEditor(undefined, request);
        assertSameOrigin(request);
        const preview=z.enum(['true','false']).optional().parse(new URL(request.url).searchParams.get('preview')||undefined);
        const data = await correctAttendanceTimeline(actor.id, (await params).id, await readBoundedJson(request, 6000),preview==='true');
        return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    catch (error) {
        return handleApiError(error);
    }
}
