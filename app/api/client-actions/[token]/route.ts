import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/http/same-origin';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { handleApiError } from '@/lib/errors';
import { readClientLink,submitClientLink } from '@/lib/services/client-action.service';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
export async function GET(_request:Request,{params}:{params:Promise<{token:string}>}){try{return NextResponse.json({success:true,data:await readClientLink((await params).token)},{headers})}catch(e){return handleApiError(e)}}
export async function POST(request:Request,{params}:{params:Promise<{token:string}>}){try{assertSameOrigin(request);return NextResponse.json({success:true,data:await submitClientLink((await params).token,await readBoundedJson(request,14000))},{headers})}catch(e){return handleApiError(e)}}
