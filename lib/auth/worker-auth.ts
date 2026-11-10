import crypto from "crypto";
import { AppError } from "@/lib/errors";

/**
 * Validates the machine-to-machine bearer token presented by the local AI worker.
 * Uses timing-safe hash comparison to prevent side-channel timing attacks.
 */
export function verifyWorkerAuth(req: Request): { authenticated: boolean; workerToken: string } {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    throw AppError.unauthorized("Missing or malformed Authorization header. Expected 'Bearer <token>'.");
  }

  const token = authHeader.substring(7).trim();
  if (!token) {
    throw AppError.unauthorized("Bearer token is empty.");
  }

  const isProd = process.env.NODE_ENV === "production";
  const expectedSecret = process.env.AI_WORKER_SECRET || (isProd ? "" : "evolix-local-ai-worker-dev-secret-key-2026");

  if (!expectedSecret) {
    throw AppError.internal("CRITICAL SECURITY ERROR: AI_WORKER_SECRET must be configured in production.");
  }

  const tokenBuffer = crypto.createHash("sha256").update(token).digest();
  const secretBuffer = crypto.createHash("sha256").update(expectedSecret).digest();

  if (!crypto.timingSafeEqual(tokenBuffer, secretBuffer)) {
    throw AppError.unauthorized("Invalid worker authentication secret.");
  }

  return { authenticated: true, workerToken: token };
}

