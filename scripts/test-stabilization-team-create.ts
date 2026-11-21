import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { AuthUser } from "../types";

async function main() {
  assert(process.env.EVOLIX_TEST_BRANCH_ID === "br-noisy-wildflower-azosc1ga", "Explicit allocated test branch required.");
  assert(process.env.DATABASE_URL && process.env.EVOLIX_TEST_DATABASE_HOST?.startsWith("ep-") && new URL(process.env.DATABASE_URL).hostname === process.env.EVOLIX_TEST_DATABASE_HOST, "Explicit isolated database host required.");
  const prisma = new PrismaClient({ log: [] });
  Object.assign(globalThis, { prisma });
  const { createTeamMemberAccount, createInternAccount } = await import("../lib/services/team.service");
  const { POST } = await import("../app/api/team/route");
  const { signSessionToken } = await import("../lib/auth/jwt");
  const { AppError } = await import("../lib/errors");
  const prefix = `team-create-${randomUUID()}`;
  const actors: AuthUser[] = ["CO_FOUNDER", "EMPLOYEE", "INTERN"].map((role, index) => ({ id: randomUUID(), name: `${prefix}-${index}`, email: `${prefix}-${index}@example.invalid`, role: role as AuthUser["role"], isActive: true }));
  const [founder, employee, intern] = actors;
  const password = `synthetic-${randomUUID()}`;
  const input = { name: "Synthetic created account", email: `${prefix}-created@example.invalid`, password };
  let failAudit = false;
  let passed = 0;
  const check = (condition: unknown, label: string) => { assert(condition, label); passed++; console.log(`PASS ${label}`); };
  const denied = async (operation: () => Promise<unknown>, status: number, label: string) => { await assert.rejects(operation, (error: unknown) => error instanceof AppError && error.statusCode === status); check(true, label); };
  prisma.$use(async (params, next) => {
    if (failAudit && params.model === "ActivityLog" && params.action === "create" && params.args?.data?.userId === founder.id) throw new Error("Synthetic team audit failure");
    return next(params);
  });
  const preserved = await prisma.user.findMany({ where: { email: { in: ["synthetic-preview-founder@example.invalid", "synthetic-preview-nfc@example.invalid"] } }, select: { id: true, updatedAt: true }, orderBy: { id: "asc" } });
  const token = async (user: AuthUser) => signSessionToken({ userId: user.id, name: user.name, email: user.email, role: user.role });
  async function request(user: AuthUser | null, body: unknown, extra: Record<string, string> = {}) {
    const cookie = user ? `evolix_session=${await token(user)}` : "";
    return POST(new Request("http://127.0.0.1:3100/api/team", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...extra }, body: JSON.stringify(body) }));
  }
  try {
    const founderHash = await bcrypt.hash(`fixture-${randomUUID()}`, 4);
    await prisma.user.createMany({ data: actors.map(actor => ({ ...actor, passwordHash: founderHash })) });
    check((await request(null, input)).status === 401, "Anonymous callers cannot create team accounts");
    check((await request(employee, input)).status === 403, "Employee API requests cannot create team accounts");
    const withoutPassword = { name: input.name, email: input.email };
    const invalid = await request(founder, withoutPassword);
    check(invalid.status === 422, "API requires an explicitly entered initial password");
    check(await prisma.user.count({ where: { email: input.email } }) === 0, "Rejected missing-password request creates no account");
    await assert.rejects(() => createTeamMemberAccount(founder, withoutPassword));
    check(await prisma.user.count({ where: { email: input.email } }) === 0, "Direct service calls cannot restore the old password fallback");
    check((await request(founder, { ...input, role: "CO_FOUNDER" })).status === 422, "API refuses founder-role injection");
    check((await request(founder, { ...input, passwordHash: "injected" })).status === 422, "API refuses caller-provided password hashes");
    check((await request(founder, { ...input, name: "x".repeat(17000) }, { "content-length": "1" })).status === 400, "Actual streamed body limit rejects a spoofed small length header");
    check((await request(founder, input, { origin: "https://attacker.invalid" })).status === 403, "Cross-site account creation is rejected before mutation");
    await denied(() => createTeamMemberAccount({ ...employee, role: "CO_FOUNDER" }, input), 403, "Service refreshes the actor role instead of trusting a stale founder object");
    await prisma.user.update({ where: { id: founder.id }, data: { isActive: false } });
    await denied(() => createTeamMemberAccount(founder, input), 401, "Service rejects a deactivated founder");
    await prisma.user.update({ where: { id: founder.id }, data: { isActive: true } });
    const response = await request(founder, { ...input, email: input.email.toUpperCase() });
    const payload = await response.json();
    check(response.status === 201 && payload.success && payload.data.email === input.email, "Founder API creates and normalizes a legitimate employee identity");
    const created = await prisma.user.findUniqueOrThrow({ where: { id: payload.data.id } });
    check(created.role === "EMPLOYEE" && created.isActive && created.passwordHash !== password && Boolean(created.passwordHash && await bcrypt.compare(password, created.passwordHash)), "Only a matching salted hash is stored for the chosen password");
    check(!JSON.stringify(payload).includes(password) && !JSON.stringify(payload).includes(created.passwordHash!) && !("passwordHash" in payload.data), "Creation response never serializes password material");
    check(await prisma.activityLog.count({ where: { entityId: created.id, action: "USER_CREATED", userId: founder.id } }) === 1, "Account creation commits its founder audit entry");
    await denied(() => createTeamMemberAccount(founder, { ...input, email: input.email.toUpperCase() }), 409, "Case-varied duplicate email is rejected");
    const trainee = await createInternAccount(founder, { ...input, email: `${prefix}-intern@example.invalid`, role: "INTERN", isActive: false });
    check(trainee.role === "INTERN" && trainee.isActive === false, "Existing intern alias preserves explicit role and inactive state");
    failAudit = true;
    const rollbackEmail = `${prefix}-rollback@example.invalid`;
    await assert.rejects(() => createTeamMemberAccount(founder, { ...input, email: rollbackEmail }));
    failAudit = false;
    check(await prisma.user.count({ where: { email: rollbackEmail } }) === 0, "An audit failure rolls back the new account atomically");
    const raceEmail = `${prefix}-race@example.invalid`;
    const race = await Promise.allSettled([createTeamMemberAccount(founder, { ...input, email: raceEmail }), createTeamMemberAccount(founder, { ...input, email: raceEmail })]);
    check(race.filter(result => result.status === "fulfilled").length === 1 && race.some(result => result.status === "rejected" && result.reason instanceof AppError && result.reason.statusCode === 409), "Concurrent duplicate creation yields one account and one conflict");
    const raced = await prisma.user.findUniqueOrThrow({ where: { email: raceEmail } });
    check(await prisma.activityLog.count({ where: { entityId: raced.id, action: "USER_CREATED" } }) === 1, "Concurrent duplicate creation leaves one matching audit entry");
    const logs = await prisma.activityLog.findMany({ where: { userId: founder.id }, select: { metadata: true } });
    check(!JSON.stringify(logs).includes(password) && !JSON.stringify(logs).includes(created.passwordHash!), "Audit metadata omits password and hash material");
    check((await prisma.user.findUniqueOrThrow({ where: { id: founder.id } })).passwordHash === founderHash, "Existing founder password is not rotated by account creation");
    const after = await prisma.user.findMany({ where: { id: { in: preserved.map(user => user.id) } }, select: { id: true, updatedAt: true }, orderBy: { id: "asc" } });
    check(JSON.stringify(after) === JSON.stringify(preserved), "Owner phone-test preview accounts remain untouched");
    await denied(() => createTeamMemberAccount(intern, input), 403, "Intern service caller cannot create an account");
    console.log(`Team creation: ${passed} isolated database/API assertions passed; no production or owner preview account mutation.`);
  } finally {
    failAudit = false;
    try {
      await prisma.$transaction(async tx => {
        await tx.activityLog.deleteMany({ where: { userId: { in: actors.map(user => user.id) } } });
        await tx.user.deleteMany({ where: { email: { startsWith: prefix, endsWith: "@example.invalid" } } });
      });
    } finally { await prisma.$disconnect(); }
  }
}
main().catch(() => { console.error("Team creation regression failed; no password material is logged."); process.exitCode = 1; });
