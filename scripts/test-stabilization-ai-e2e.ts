import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

async function main() {
  const database = process.env.DATABASE_URL;
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const baseURL = process.env.EVOLIX_TEST_BASE_URL;
  const output = process.env.EVOLIX_TEST_OUTPUT;
  const password = process.env.EVOLIX_TEST_PASSWORD;
  const workerSecret = process.env.AI_WORKER_SECRET;
  const ollamaURL = process.env.OLLAMA_BASE_URL;
  assert(database && expectedHost?.startsWith("ep-") && new URL(database).hostname === expectedHost, "Explicit isolated database required.");
  assert(baseURL && new URL(baseURL).hostname === "127.0.0.1" && ["http:", "https:"].includes(new URL(baseURL).protocol), "An explicit loopback app URL is required.");
  assert(ollamaURL && new URL(ollamaURL).hostname === "127.0.0.1", "An explicit loopback Ollama endpoint is required.");
  assert(output && password && workerSecret && workerSecret.length >= 32, "Evidence folder, synthetic password and explicit worker secret required.");
  assert(path.resolve(output).toLowerCase().startsWith(path.resolve("D:/Codex Output").toLowerCase() + path.sep), "Evidence must stay under D:/Codex Output.");
  assert(!existsSync(path.join(output, ".env")) && !existsSync(path.join(output, "tools/evolix-ai-worker/.env")), "Worker imports require an evidence directory without ambient env files.");
  const { prisma } = await import("../lib/db/prisma");
  const bcrypt = await import("bcryptjs");
  const { leadSummaryResultSchema } = await import("../lib/validation/ai");
  if (await prisma.user.count({ where: { NOT: { email: { endsWith: "@example.invalid", mode: "insensitive" } } } })) {
    await prisma.$disconnect();
    throw new Error("Refusing real AI tests: accounts outside the synthetic namespace exist in this database.");
  }
  if (await prisma.aiJob.count({ where: { status: { in: ["QUEUED", "PROCESSING"] } } })) {
    await prisma.$disconnect();
    throw new Error("Refusing to claim jobs: the isolated queue must have no preexisting active jobs.");
  }
  await mkdir(output, { recursive: true });
  const originalCwd = process.cwd();
  const run = `ai-real-${randomUUID()}`;
  const users = ["CO_FOUNDER", "EMPLOYEE", "EMPLOYEE"].map((role, index) => ({
    id: randomUUID(), name: `${run}-user-${index}`, email: `${run}-${index}@example.invalid`,
    role: role as "CO_FOUNDER" | "EMPLOYEE", isActive: true,
  }));
  const [founder, employee, other] = users;
  const leadIds = [randomUUID(), randomUUID()];
  const assertions: string[] = [];
  const gaps = ["Daemon offline recovery, real call-summary approval and multilingual human-call accuracy are not covered by this bounded lead-summary test."];
  const check = (condition: unknown, label: string) => { assert(condition, label); assertions.push(label); console.log(`PASS ${label}`); };
  async function api(endpoint: string, payload?: unknown, cookie?: string, bearer?: string) {
    const response = await fetch(new URL(endpoint, baseURL), {
      method: payload === undefined ? "GET" : "POST",
      headers: { ...(payload === undefined ? {} : { "Content-Type": "application/json" }), ...(cookie ? { Cookie: cookie } : {}), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }), signal: AbortSignal.timeout(60_000),
    });
    const body = await response.json();
    return { response, body };
  }
  async function login(user: typeof users[number]) {
    const { response } = await api("/api/auth/login", { email: user.email, password });
    check(response.status === 200, `${user.role} authenticates through actual login`);
    const match = /(?:^|,\s*)evolix_session=([^;]+)/.exec(response.headers.get("set-cookie") || "");
    assert(match, "Login must issue a real session cookie.");
    return `evolix_session=${match[1]}`;
  }
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.createMany({ data: users.map((user) => ({ ...user, passwordHash })) });
    await prisma.lead.createMany({ data: [
      { id: leadIds[0], name: `${run}-website`, email: `${run}-lead@example.invalid`, companyName: "Synthetic Example Company", source: "WEBSITE", service: "Website redesign", status: "NEW", assignedToId: employee.id, notes: "The customer requests a website redesign proposal and a follow-up next Monday. No budget has been agreed." },
      { id: leadIds[1], name: `${run}-unrelated`, email: `${run}-other@example.invalid`, source: "WEBSITE", assignedToId: other.id },
    ] });
    const founderCookie = await login(founder);
    const employeeCookie = await login(employee);
    const otherCookie = await login(other);
    const denied = await api("/api/ai/jobs", { taskType: "LEAD_SUMMARY", payload: { leadId: leadIds[1] } }, employeeCookie);
    check(denied.response.status === 403, "Assigned employee cannot create a summary for another lead");
    const unauthenticatedClaim = await api("/api/ai/worker/claim", { workerId: run, supportedTasks: ["LEAD_SUMMARY"] });
    check(unauthenticatedClaim.response.status === 401, "Worker claim requires its configured machine credential");
    const invalidClaim = await api("/api/ai/worker/claim", { workerId: run }, undefined, randomUUID());
    check(invalidClaim.response.status === 401, "Wrong worker credential cannot claim jobs");
    const idempotencyKey = randomUUID();
    const request = { taskType: "LEAD_SUMMARY", payload: { leadId: leadIds[0], leadDetails: { name: "FORGED CLIENT CONTEXT" } }, idempotencyKey };
    const created = await api("/api/ai/jobs", request, employeeCookie);
    check(created.response.status === 201 && created.body.data?.status === "QUEUED", "Real authenticated API creates a queued lead summary");
    const jobId: string = created.body.data.id;
    const duplicate = await api("/api/ai/jobs", request, employeeCookie);
    check(duplicate.body.data?.id === jobId && await prisma.aiJob.count({ where: { idempotencyKey } }) === 1, "Repeated creation retains one idempotent job");
    check((await api("/api/ai/jobs", { ...request, payload: { leadId: leadIds[1] } }, otherCookie)).response.status === 409, "A reused idempotency key cannot disclose another actor's lead job");
    check((await api("/api/ai/jobs", { ...request, payload: { leadId: leadIds[1] } }, founderCookie)).response.status === 409, "A reused key cannot return a job for a different lead request");
    check((await api(`/api/ai/jobs/${jobId}`, undefined, otherCookie)).response.status === 403, "Another employee cannot inspect the job result");

    // The worker's legacy env loader resolves from cwd. Use an empty evidence folder,
    // explicit loopback endpoints and parent-injected credentials, never repository .env.
    process.chdir(output);
    process.env.EVOLIX_API_URL = baseURL;
    process.env.AI_WORKER_ID = run;
    process.env.AI_LEASE_SECONDS = "300";
    process.env.OLLAMA_TEXT_MODEL = "qwen3.5:4b";
    const { EvolixApiClient } = await import("../tools/evolix-ai-worker/src/client");
    const { OllamaClient } = await import("../tools/evolix-ai-worker/src/ollama");
    const { processLeadSummaryTask } = await import("../tools/evolix-ai-worker/src/tasks/lead-summary");
    const client = new EvolixApiClient();
    const ollama = new OllamaClient(ollamaURL, "qwen3.5:4b");
    check((await ollama.verifyModel()).ok, "Existing real qwen3.5:4b is available without a download");
    const first = await client.claimJob();
    assert(first && first.id === jobId, "Only the allocated synthetic job may be claimed.");
    check(first.payload.leadId === leadIds[0] && first.payload.leadDetails.name === `${run}-website`, "Claimed payload contains authoritative correct-lead context");
    check(first.payload.leadDetails.name !== "FORGED CLIENT CONTEXT", "Browser-provided context cannot replace the server lead record");
    const wrong = await api("/api/ai/worker/complete", { jobId, leaseToken: randomUUID(), result: {} }, undefined, workerSecret);
    check(wrong.response.status === 409, "Wrong lease token cannot complete the job");
    await prisma.aiJob.update({ where: { id: jobId }, data: { leaseExpiresAt: new Date(Date.now() - 1000) } });
    const expiredHeartbeat = await api("/api/ai/worker/heartbeat", { jobId, leaseToken: first.leaseToken, leaseSeconds: 300 }, undefined, workerSecret);
    check(expiredHeartbeat.response.status === 409, "Expired lease cannot renew before a replacement claims it");
    const expiredCompletion = await api("/api/ai/worker/complete", { jobId, leaseToken: first.leaseToken, result: {} }, undefined, workerSecret);
    check(expiredCompletion.response.status === 409, "Expired lease cannot complete before a replacement claims it");
    const reclaimed = await client.claimJob();
    assert(reclaimed && reclaimed.id === jobId);
    check(reclaimed.leaseToken !== first.leaseToken && reclaimed.attempts === 2, "Real reclaim issues a fresh fencing token and increments the attempt");
    check((await api("/api/ai/worker/complete", { jobId, leaseToken: first.leaseToken, result: {} }, undefined, workerSecret)).response.status === 409, "Reclaimed job rejects the previous worker token");
    const beforeActivities = await prisma.leadActivity.count({ where: { leadId: { in: leadIds } } });
    let pendingHeartbeat: Promise<void> = Promise.resolve();
    let heartbeatFailed = false;
    const heartbeat = setInterval(() => { pendingHeartbeat = pendingHeartbeat.then(async () => { if (!await client.sendHeartbeat(jobId, reclaimed.leaseToken)) heartbeatFailed = true; }); }, 15_000);
    const inferenceStarted = Date.now();
    let task;
    try { task = await processLeadSummaryTask(reclaimed.payload, ollama); }
    finally { clearInterval(heartbeat); await pendingHeartbeat; }
    check(!heartbeatFailed, "Real inference retains its lease through authenticated heartbeats");
    assert(task.success && task.result, "The installed model must return a successful real lead analysis.");
    const structured = leadSummaryResultSchema.parse(task.result);
    check(structured.summary !== "Lead summary generated." && structured.summary.length > 20 && structured.customerRequirements.length > 0, "Real model returns meaningful structured requirements, beyond fallback placeholders");
    check(structured.budget === null, "No agreed budget is invented for the synthetic lead");
    await client.completeJob(jobId, reclaimed.leaseToken, structured);
    const persisted = await prisma.aiJob.findUniqueOrThrow({ where: { id: jobId } });
    check(persisted.status === "COMPLETED" && persisted.createdById === employee.id && (persisted.payload as { leadId?: string }).leadId === leadIds[0], "Actual completion endpoint persists the result on the correct user's lead job");
    check((await api(`/api/ai/jobs/${jobId}`, undefined, founderCookie)).response.status === 200, "Founder can inspect the completed real result for review");
    check(await prisma.leadActivity.count({ where: { leadId: { in: leadIds } } }) === beforeActivities, "AI completion does not automatically save or contaminate CRM activities");
    check((await prisma.lead.findUniqueOrThrow({ where: { id: leadIds[0] } })).status === "NEW", "AI inference does not automatically change sales status");
    const approvalPath = `/api/ai/jobs/${jobId}/approve`;
    const reviewedContent = `Reviewed synthetic summary: ${structured.summary}`;
    check((await api(approvalPath, { content: reviewedContent }, employeeCookie)).response.status === 403, "Employees cannot approve AI lead summaries");
    check((await api(approvalPath, { content: reviewedContent, leadId: leadIds[1] }, founderCookie)).response.status === 422, "Approval rejects a forged target lead instead of redirecting the note");
    const approvals = await Promise.all([api(approvalPath, { content: reviewedContent }, founderCookie), api(approvalPath, { content: reviewedContent }, founderCookie)]);
    check(approvals.every(({ response, body }) => [200, 201].includes(response.status) && body.success), "Concurrent founder approval returns the same saved result");
    const saved = await prisma.leadActivity.findMany({ where: { metadata: { path: ["aiJobId"], equals: jobId } } });
    check(saved.length === 1 && saved[0].leadId === leadIds[0] && saved[0].userId === founder.id && saved[0].content === reviewedContent, "Human approval saves exactly one reviewed note to the job's authoritative lead");
    const savedMetadata = saved[0].metadata as Record<string, unknown>;
    check(savedMetadata.approvedByUserId === founder.id && savedMetadata.verifiedLeadId === leadIds[0] && savedMetadata.humanEdited === true && typeof savedMetadata.approvedAt === "string", "Saved note retains job association, review actor/time and edit metadata");
    check(await prisma.activityLog.count({ where: { userId: founder.id, metadata: { path: ["operation"], equals: "AI_LEAD_SUMMARY_APPROVED" } } }) === 1, "Concurrent approval writes one audit event");
    check((await api(approvalPath, { content: reviewedContent }, founderCookie)).response.status === 200, "Repeated approval is idempotent");
    check((await api(approvalPath, { content: "Different later text" }, founderCookie)).response.status === 409, "A repeated approval cannot overwrite the recorded review text");
    check(await prisma.leadActivity.count({ where: { leadId: leadIds[1] } }) === 0 && (await prisma.lead.findUniqueOrThrow({ where: { id: leadIds[0] } })).status === "NEW", "Human approval changes no unrelated lead or sales status");
    await writeFile(path.join(output, "real-ai-queue-result.json"), JSON.stringify({ scope: "Bounded real lead-summary queue task; not daemon/offline-recovery or call-approval acceptance", assertions, gaps, inferenceSeconds: (Date.now() - inferenceStarted) / 1000, model: "qwen3.5:4b", result: structured }, null, 2));
    console.log(`Real AI queue: ${assertions.length} assertions passed; ${gaps.length} explicit workflow gap; real installed model, no mocked inference.`);
  } finally {
    process.chdir(originalCwd);
    try {
      await prisma.$transaction(async (tx) => {
        await tx.aiJob.deleteMany({ where: { createdById: { in: users.map((user) => user.id) } } });
        await tx.leadActivity.deleteMany({ where: { leadId: { in: leadIds } } });
        await tx.lead.deleteMany({ where: { id: { in: leadIds } } });
        await tx.activityLog.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await tx.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
      });
    } finally { await prisma.$disconnect(); }
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof assert.AssertionError ? error.message : "Real AI queue regression failed; inspect the isolated test environment.");
  process.exitCode = 1;
});
