import assert from "node:assert/strict";
import { assertSameOrigin } from "../lib/http/same-origin";
import { AppError } from "../lib/errors";
const previous = process.env.APP_ORIGIN;
let checks = 0;
const request = (origin?: string, extra: Record<string, string> = {}) => new Request("http://127.0.0.1:3100/api/synthetic", { headers: { ...(origin ? { origin } : {}), ...extra } });
try {
  delete process.env.APP_ORIGIN;
  assertSameOrigin(request("http://127.0.0.1:3100")); checks++;
  process.env.APP_ORIGIN = "https://crm.example.invalid";
  assertSameOrigin(request("https://crm.example.invalid")); checks++;
  assertSameOrigin(request()); checks++;
  for (const origin of ["https://crm.example.invalid.attacker.invalid", "https://attacker.invalid/?crm.example.invalid", "http://crm.example.invalid", "https://crm.example.invalid:8443", "null", "invalid", "https://crm.example.invalid/path"]) {
    assert.throws(() => assertSameOrigin(request(origin)), (error: unknown) => error instanceof AppError && error.statusCode === 403); checks++;
  }
  assert.throws(() => assertSameOrigin(request("https://crm.example.invalid", { "sec-fetch-site": "cross-site" })), (error: unknown) => error instanceof AppError && error.statusCode === 403); checks++;
  assert.throws(() => assertSameOrigin(request("https://attacker.invalid", { "x-forwarded-host": "attacker.invalid", "x-forwarded-proto": "https" })), (error: unknown) => error instanceof AppError && error.statusCode === 403); checks++;
  process.env.APP_ORIGIN = "https://crm.example.invalid/unsafe-path";
  assert.throws(() => assertSameOrigin(request("https://crm.example.invalid")), (error: unknown) => error instanceof AppError && error.statusCode === 500); checks++;
  console.log(`Origin security: ${checks} assertions passed; configured TLS-proxy origin works, cross-site and forged forwarded origins fail closed.`);
} finally { if (previous === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous; }
