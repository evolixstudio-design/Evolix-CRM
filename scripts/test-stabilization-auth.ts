import assert from "node:assert/strict";
import { NextRequest } from "next/server";

async function main() {
  let databaseWrites = 0;
  Object.assign(globalThis, { prisma: {
    $queryRaw: async () => { throw new Error("SYNTHETIC_DATABASE_SECRET"); },
    attendance: { create: async () => { databaseWrites++; throw new Error("Unexpected write"); } },
  } });
  const { POST } = await import("../app/api/attendance/qr-scan/route");
  let checks = 0;
  for (const payload of [{ email: "synthetic@example.invalid" }, { userId: "synthetic-user" },
    { email: "synthetic@example.invalid", password: "" }, { email: "synthetic@example.invalid", password: "wrong", token: "invalid" }]) {
    const result = await POST(new NextRequest("http://127.0.0.1:3100/api/attendance/qr-scan", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }));
    assert.equal(result.status, 401);
    assert.equal(result.headers.has("set-cookie"), false);
    checks += 2;
  }
  assert.equal(databaseWrites, 0); checks++;
  const { GET } = await import("../app/api/health/route");
  const health = await GET();
  assert.equal(health.status, 503);
  assert.equal((await health.text()).includes("SYNTHETIC_DATABASE_SECRET"), false); checks += 2;
  const { verifyWorkerAuth } = await import("../lib/auth/worker-auth");
  const { AppError } = await import("../lib/errors");
  const previousSecret = process.env.AI_WORKER_SECRET;
  try {
    delete process.env.AI_WORKER_SECRET;
    const request = (token: string) => new Request("http://127.0.0.1/api/ai/worker/claim", { headers: { authorization: `Bearer ${token}` } });
    assert.throws(() => verifyWorkerAuth(request("synthetic-unconfigured")), (error: unknown) => error instanceof AppError && error.statusCode === 503); checks++;
    process.env.AI_WORKER_SECRET = "synthetic-explicit-worker-test-only";
    assert.throws(() => verifyWorkerAuth(request("evolix-local-ai-worker-dev-secret-key-2026")), (error: unknown) => error instanceof AppError && error.statusCode === 401); checks++;
    assert.equal(verifyWorkerAuth(request(process.env.AI_WORKER_SECRET)).authenticated, true); checks++;
  } finally {
    if (previousSecret === undefined) delete process.env.AI_WORKER_SECRET; else process.env.AI_WORKER_SECRET = previousSecret;
  }
  console.log(`Authentication regression: ${checks} assertions passed; no QR login bypass, session minting, attendance writes, or raw health-error disclosure.`);
}
main().catch((error) => { console.error(error instanceof Error ? error.message : "Authentication tests failed"); process.exitCode = 1; });
