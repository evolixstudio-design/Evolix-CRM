import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AuthUser } from "../types";
import { AppError } from "../lib/errors";
import { assertNativeBackupOrigin, createNativeBackupService, readBoundedNativeBackupJson } from "../lib/services/native-backup.service";

async function main() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Real network access is forbidden in native backup unit tests."); };
  const key = `synthetic-provider-key-${randomUUID()}`;
  const monitorSecret = randomUUID() + randomUUID();
  const env = { NEON_BACKUP_API_KEY: key, NEON_BACKUP_PROJECT_ID: "synthetic-project-123", NEON_BACKUP_SOURCE_BRANCH_ID: "br-source-test",
    NEON_BACKUP_MONITOR_SECRET: monitorSecret, NEON_BACKUP_MONITOR_ENABLED: "true" };
  const actor: AuthUser = { id: randomUUID(), name: "Synthetic founder", email: "synthetic@example.invalid", role: "CO_FOUNDER", isActive: true };
  const fixedNow = new Date("2026-11-20T12:00:00.000Z");
  const source = { id: env.NEON_BACKUP_SOURCE_BRANCH_ID, project_id: env.NEON_BACKUP_PROJECT_ID, name: "production", current_state: "ready", default: true, created_at: "2026-11-01T00:00:00Z" };
  const point = { ...source, id: "br-recovery-test", name: "evolix-recovery-20261120T110000Z-1234abcd", parent_id: source.id,
    parent_lsn: "0/123AB", parent_timestamp: "2026-11-20T10:59:00Z", default: false, created_at: "2026-11-20T11:00:00Z", logical_size: 1024 };
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  let history: unknown[] = [source, point];
  let branchResponse: unknown = point;
  let responseFailure: "http" | "json" | "scope" | "timeout" | null = null;
  let paginated = false;
  let aborted = false;
  let passed = 0;
  const check = (condition: unknown, label: string) => { assert(condition, label); passed++; console.log(`PASS ${label}`); };
  const reject = async (fn: () => Promise<unknown>, status: number, label: string) => {
    await assert.rejects(fn, (error: unknown) => error instanceof AppError && error.statusCode === status, label);
    passed++; console.log(`PASS ${label}`);
  };
  const fakeFetch: typeof fetch = async (url, init) => {
    const address = String(url);
    calls.push({ url: address, init });
    check(new URL(address).origin === "https://console.neon.tech", "Provider requests stay on the fixed Neon origin");
    if (responseFailure === "timeout") return new Promise<Response>((_resolve, fail) => {
      init?.signal?.addEventListener("abort", () => { aborted = true; fail(new Error(key)); }, { once: true });
    });
    if (responseFailure === "http") return new Response(`Provider echoed ${key}`, { status: 500 });
    if (responseFailure === "json") return new Response(`Not JSON ${key}`, { status: 200 });
    if (responseFailure === "scope") return Response.json({ branch: { ...source, project_id: "foreign-project-456" } });
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      return Response.json({ branch: { ...point, id: "br-created-test", name: body.branch.name, parent_id: body.branch.parent_id },
        roles: [{ password: key }], connection_uris: [{ connection_uri: key }], secret: key });
    }
    if (new URL(address).search) return Response.json({ branches: history, ...(paginated ? { pagination: { next: "opaque-next-cursor" } } : {}), secret: key });
    return Response.json({ branch: address.endsWith(source.id) ? source : branchResponse, roles: [{ password: key }] });
  };
  const service = () => createNativeBackupService({ env, fetchImpl: fakeFetch, now: () => fixedNow, timeoutMs: 5 });
  try {
    await assert.rejects(() => readBoundedNativeBackupJson(new Request("https://crm.example.invalid/api/backup/native", {
      method: "POST", headers: { "content-length": "1" }, body: JSON.stringify({ value: "é".repeat(100) }),
    }), 64));
    check(true, "Actual UTF-8 request bytes are bounded despite an inaccurate content-length header");
    await assert.rejects(() => readBoundedNativeBackupJson(new Response(JSON.stringify({ value: "x".repeat(100) })), 64));
    check(true, "Chunked provider response bytes are bounded without a content-length header");
    assert.deepEqual(await readBoundedNativeBackupJson(Response.json({ synthetic: true }), 64), { synthetic: true });
    check(true, "Bounded streaming JSON preserves valid small provider responses");
    const unavailable = createNativeBackupService({ env: {}, fetchImpl: fakeFetch, now: () => fixedNow });
    const unconfigured = await unavailable.getStatus(actor);
    check(!unconfigured.configured && unconfigured.health === "UNCONFIGURED" && unconfigured.missingConfiguration.length === 3, "Unconfigured status fails closed without inventing backup availability");
    await reject(() => unavailable.perform(actor, { action: "CREATE_RECOVERY_POINT" }), 409, "Unconfigured native recovery cannot mutate provider state");
    check(calls.length === 0, "Missing configuration performs zero provider requests");
    for (const role of ["EMPLOYEE", "INTERN"] as const) {
      await reject(() => service().getStatus({ ...actor, role }), 403, `${role} cannot inspect native recovery history`);
      await reject(() => service().perform({ ...actor, role }, { action: "CREATE_RECOVERY_POINT" }), 403, `${role} cannot create native recovery points`);
    }
    await reject(() => service().getStatus({ ...actor, isActive: false }), 401, "Inactive founder cannot administer recovery");
    check(calls.length === 0, "Role checks happen before provider requests");
    const initial = await service().getStatus(actor);
    check(initial.history.length === 1 && initial.history[0].id === point.id, "History contains only managed points for the configured source");
    check(initial.health === "RECENT_POINT" && initial.latestReadyAt === point.created_at, "Monitoring reports point creation age rather than claiming recovery validation");
    check(initial.history[0].catalogVerification === "NOT_RUN" && initial.history[0].providerReady, "Provider readiness never becomes catalog verification");
    check(!JSON.stringify(initial).includes(key) && !JSON.stringify(service()).includes(key), "Neither overview nor service serialization exposes provider secrets");
    const created = await service().perform(actor, { action: "CREATE_RECOVERY_POINT" });
    check(created.kind === "RECOVERY_POINT" && created.sourceBranchId === source.id && !JSON.stringify(created).includes(key), "Create returns sanitized native point metadata only");
    const creation = JSON.parse(String(calls.at(-1)?.init?.body));
    check(creation.branch.parent_id === source.id && creation.branch.init_source === "parent-data" && !creation.endpoints, "Native point forks the allowlisted source with data and no compute");
    check(creation.annotation_value["evolix-actor-id"] === actor.id, "Provider annotation retains the authorized operation actor");
    const rehearsal = await service().perform(actor, { action: "PREPARE_REHEARSAL", recoveryPointId: point.id, confirmation: "ISOLATED_BRANCH_ONLY" });
    check(rehearsal.kind === "REHEARSAL_BRANCH" && rehearsal.parentId === point.id && rehearsal.catalogVerification === "NOT_RUN", "Rehearsal prepares a new isolated child without claiming validation");
    check(calls.filter((call) => call.init?.method === "POST").every((call) => new URL(call.url).pathname === `/api/v2/projects/${env.NEON_BACKUP_PROJECT_ID}/branches`), "No mutation calls restore, reset, delete, endpoint or production-promotion APIs");
    for (const input of [
      { action: "CREATE_RECOVERY_POINT", projectId: "foreign-project" },
      { action: "CREATE_RECOVERY_POINT", sourceBranchId: "br-foreign" },
      { action: "PREPARE_REHEARSAL", recoveryPointId: point.id },
      { action: "PREPARE_REHEARSAL", recoveryPointId: point.id, confirmation: "ISOLATED_BRANCH_ONLY", targetBranchId: source.id },
      { action: "RESTORE_PRODUCTION" },
    ]) {
      const before = calls.length;
      await reject(() => service().perform(actor, input), 422, "Browser-selected project/target or unconfirmed action is rejected");
      check(calls.length === before, "Invalid recovery input is rejected before provider access");
    }
    await reject(() => service().perform(actor, { action: "PREPARE_REHEARSAL", recoveryPointId: source.id, confirmation: "ISOLATED_BRANCH_ONLY" }), 400, "Configured source/default branch can never be a rehearsal target");
    branchResponse = { ...point, parent_id: "br-other-source" };
    await reject(() => service().perform(actor, { action: "PREPARE_REHEARSAL", recoveryPointId: point.id, confirmation: "ISOLATED_BRANCH_ONLY" }), 400, "Recovery point from a different source is rejected");
    branchResponse = point;
    history = [{ ...point, created_at: "2026-11-18T11:00:00Z" }];
    check((await service().getStatus(actor)).health === "STALE_POINT", "Old managed points produce a stale-age result");
    history = [{ ...point, current_state: "init" }];
    check((await service().getStatus(actor)).health === "NO_READY_POINT", "Initializing provider branches do not count as ready recovery points");
    history = [{ ...point, parent_timestamp: "", parent_lsn: "" }];
    check((await service().getStatus(actor)).history[0].sourceTimestamp === null, "Provider-omitted source timestamps remain explicitly unknown");
    history = [];
    paginated = true;
    const beforePages = calls.length;
    const incomplete = await service().getStatus(actor);
    check(incomplete.health === "HISTORY_INCOMPLETE" && incomplete.historyIncomplete && calls.length - beforePages === 4, "History pagination is bounded and never claims completeness after truncation");
    paginated = false;
    history = [point];
    for (const mode of ["http", "json", "scope", "timeout"] as const) {
      responseFailure = mode;
      let publicError = "";
      try { await service().getStatus(actor); assert.fail("Provider failure must reject"); }
      catch (error) { assert(error instanceof AppError); publicError = `${error.message} ${JSON.stringify(error)}`; }
      check(!publicError.includes(key), `Provider ${mode} errors never expose keys or raw response bodies`);
    }
    check(aborted, "Provider requests abort at the bounded timeout");
    responseFailure = null;
    const beforeMonitoring = calls.length;
    await reject(() => service().monitor(null), 401, "Monitoring rejects missing authorization");
    await reject(() => service().monitor("Bearer invalid"), 401, "Monitoring rejects incorrect authorization");
    check(calls.length === beforeMonitoring, "Monitoring authorization fails before provider access");
    const disabled = createNativeBackupService({ env: { ...env, NEON_BACKUP_MONITOR_ENABLED: "false" }, fetchImpl: fakeFetch, now: () => fixedNow });
    check((await disabled.monitor(`Bearer ${monitorSecret}`)).health === "DISABLED" && calls.length === beforeMonitoring, "Monitoring is disabled unless explicitly enabled");
    check((await service().monitor(`Bearer ${monitorSecret}`)).health === "RECENT_POINT", "Authorized monitoring reports real adapter point-age state");
    check(calls.slice(beforeMonitoring).every((call) => call.init?.method === "GET"), "Monitoring is read-only and never creates or deletes recovery points");
    assertNativeBackupOrigin(new Request("https://crm.example.invalid/api/backup/native", { headers: { origin: "https://crm.example.invalid" } }));
    check(true, "Same-origin native recovery request is allowed after authentication");
    for (const headers of [{ origin: "https://crm.example.invalid.attacker.invalid" }, { "sec-fetch-site": "cross-site" }]) {
      assert.throws(() => assertNativeBackupOrigin(new Request("https://crm.example.invalid/api/backup/native", { headers })), (error: unknown) => error instanceof AppError && error.statusCode === 403);
      check(true, "Cross-site recovery requests are rejected");
    }
    console.log(`Native backup adapter: ${passed} assertions passed. Transport mocked; database/catalog/provider acceptance NOT RUN.`);
  } finally { globalThis.fetch = originalFetch; }
}

main().catch((error) => { console.error(error instanceof assert.AssertionError ? error.message : "Native backup unit tests failed."); process.exitCode = 1; });
