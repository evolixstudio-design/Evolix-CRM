import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { AppError, handleApiError } from "@/lib/errors";
import { z } from "zod";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { getCredentialSecretStatus, storeCredentialSecret, revealCredentialSecret } from "@/lib/services/credential-secret.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

function privateResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return response;
}

async function handle(req: Request, context: Context, action: "status" | "store" | "reveal") {
  try {
    const actor = await requireAuth(undefined, req);
    const id = z.string().uuid().parse((await context.params).id);
    if (action !== "status") assertSameOrigin(req, "Secret requests must originate from this application.");
    let input: unknown;
    if (action !== "status") {
      try { input = await readBoundedJson(req, 128 * 1024); }
      catch { throw AppError.badRequest("Expected valid credential secret JSON no larger than 128 KiB."); }
    }
    const data = action === "status" ? await getCredentialSecretStatus(actor.id, id)
      : action === "store" ? await storeCredentialSecret(actor.id, id, input)
      : await revealCredentialSecret(actor.id, id, input);
    return privateResponse(NextResponse.json({ success: true, data }));
  } catch (error) { return privateResponse(handleApiError(error)); }
}

export const GET = (req: Request, context: Context) => handle(req, context, "status");
export const PUT = (req: Request, context: Context) => handle(req, context, "store");
export const POST = (req: Request, context: Context) => handle(req, context, "reveal");
