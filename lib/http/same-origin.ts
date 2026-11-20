import { AppError } from "@/lib/errors";

/** A trusted canonical origin supports TLS proxies without trusting forwarded headers. */
export function assertSameOrigin(request: Request, message = "Cross-origin requests are rejected.") {
  if (request.headers.get("sec-fetch-site") === "cross-site") throw AppError.forbidden(message);
  const origin = request.headers.get("origin");
  if (!origin) return; // Authenticated non-browser callers have their own authorization gate.
  let expected: string;
  try {
    const configured = process.env.APP_ORIGIN;
    const canonical = new URL(configured || request.url);
    if (!["https:", "http:"].includes(canonical.protocol) || canonical.username || canonical.password ||
        (configured && (canonical.pathname !== "/" || canonical.search || canonical.hash))) throw new Error();
    expected = canonical.origin;
  } catch { throw AppError.internal("The application origin is not configured correctly."); }
  try { if (new URL(origin).origin === expected && origin === expected) return; } catch {}
  throw AppError.forbidden(message);
}
