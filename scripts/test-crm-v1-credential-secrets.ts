import {assertLocalPacketDatabase} from './crm-v1-local-test-guard';
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AuthUser } from "../types";

async function main() {
  await assertLocalPacketDatabase();
  const previousKeys = process.env.CREDENTIAL_ENCRYPTION_KEYS;
  const previousVersion = process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY;
  process.env.CREDENTIAL_ENCRYPTION_KEYS = JSON.stringify({ v1: randomBytes(32).toString("base64"), v2: randomBytes(32).toString("base64") });
  process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY = "v1";
  const { prisma } = await import("../lib/db/prisma");
  const service = await import("../lib/services/credential-secret.service");
  const registry = await import("../lib/services/credential.service");
  const bcrypt = await import("bcryptjs");
  const { AppError } = await import("../lib/errors");
  const run = `credential-secret-${randomUUID()}`;
  const password = `SYNTHETIC_PASSWORD_${randomUUID()}`;
  const plaintext = `SYNTHETIC_SECRET_${randomUUID()}`;
  const credentialId = randomUUID();
  const lockoutCredentialId = randomUUID();
  const users: AuthUser[] = ["CO_FOUNDER", "EMPLOYEE", "EMPLOYEE", "INTERN"].map((role, index) => ({ id: randomUUID(), name: `${run}-${index}`, email: `${run}-${index}@example.invalid`, role: role as AuthUser["role"], isActive: true }));
  const [founder, employee, other, intern] = users;
  let blockAudit = false;
  let passed = 0;
  const check = (condition: unknown, label: string) => { assert(condition, label); passed++; console.log(`PASS ${label}`); };
  async function denied(action: () => Promise<unknown>, status: number, label: string) {
    await assert.rejects(action, (error: unknown) => error instanceof AppError && error.statusCode === status, label); passed++; console.log(`PASS ${label}`);
  }
  prisma.$use(async (params, next) => {
    if (blockAudit && params.model === "ActivityLog" && params.action === "create" && params.args?.data?.entityId === credentialId && params.args?.data?.metadata?.operation === "CREDENTIAL_SECRET_REVEALED") throw new Error("Synthetic reveal audit failure");
    return next(params);
  });
  try {
    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.user.createMany({ data: users.map((user) => ({ ...user, passwordHash })) });
    await prisma.credentialRegistry.create({ data: { id: credentialId, accountTitle: run, providerName: "Synthetic external vault", category: "INTERNAL_TOOL", loginUsernameOrEmail: "", vaultItemUrl: "https://vault.example.invalid/existing-pointer", createdById: founder.id } });
    await prisma.credentialAccessMember.create({ data: { credentialId, userId: employee.id, grantedById: founder.id,role:"VIEWER" } });
    check(!(await service.getCredentialSecretStatus(founder.id, credentialId)).hasSecret, "Existing external-vault metadata starts without a stored secret");
    await denied(() => service.storeCredentialSecret(employee.id, credentialId, { secret: plaintext, currentPassword: password }), 403, "Granted employees cannot replace secret material");
    await denied(() => service.storeCredentialSecret(founder.id, credentialId, { secret: plaintext, currentPassword: "synthetic-wrong" }), 401, "Wrong step-up password cannot write a secret");
    check(await prisma.credentialSecret.count({ where: { credentialId } }) === 0, "Failed verification creates no secret row");
    check(await prisma.activityLog.count({ where: { userId: founder.id, metadata: { path: ["operation"], equals: "CREDENTIAL_STEP_UP_FAILED" } } }) === 1, "Failed password verification commits its audit log before returning401");
    await service.storeCredentialSecret(founder.id, credentialId, { secret: plaintext, currentPassword: password });
    const encrypted = await prisma.credentialSecret.findUniqueOrThrow({ where: { credentialId } });
    check(encrypted.ciphertext !== plaintext && !JSON.stringify(encrypted).includes(plaintext), "Database stores only encrypted material");
    check((await service.getCredentialSecretStatus(employee.id,credentialId)).canReveal===false,"Viewer sees metadata-only access");
    await denied(()=>service.revealCredentialSecret(employee.id,credentialId,{currentPassword:password}),403,"Viewer grant cannot reveal encrypted secret");
    await prisma.credentialAccessMember.updateMany({where:{credentialId,userId:employee.id},data:{role:'OPERATOR'}});
    check((await service.revealCredentialSecret(employee.id, credentialId, { currentPassword: password })).secret === plaintext, "Explicitly granted employee can reveal after password verification");
    await denied(() => service.revealCredentialSecret(other.id, credentialId, { currentPassword: password }), 403, "An unrelated employee cannot reveal a secret");
    await denied(() => service.revealCredentialSecret(intern.id, credentialId, { currentPassword: password }), 403, "Intern secret reveal is denied");
    const detail = JSON.stringify(await registry.getCredentialById(founder, credentialId));
    const list = JSON.stringify(await registry.listCredentials(founder, { page: 1, limit: 20, search: run, isArchived: false }));
    check(!detail.includes(plaintext) && !list.includes(plaintext) && !detail.includes("ciphertext") && !list.includes("ciphertext") && !detail.includes(encrypted.ciphertext), "Registry list and detail never serialize secret material or ciphertext");
    check((await prisma.credentialRegistry.findUniqueOrThrow({ where: { id: credentialId } })).vaultItemUrl === "https://vault.example.invalid/existing-pointer", "Encrypted storage preserves existing external-vault references");
    process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY = "v2";
    check((await service.revealCredentialSecret(founder.id, credentialId, { currentPassword: password })).secret === plaintext, "Old-version records remain decryptable after selecting a new active key");
    await service.storeCredentialSecret(founder.id, credentialId, { secret: plaintext, currentPassword: password });
    check((await prisma.credentialSecret.findUniqueOrThrow({ where: { credentialId } })).keyVersion === "v2" && (await service.revealCredentialSecret(founder.id, credentialId, { currentPassword: password })).secret === plaintext, "Founder replacement uses the new key version and remains decryptable");
    blockAudit = true;
    await assert.rejects(() => service.revealCredentialSecret(founder.id, credentialId, { currentPassword: password }), /Synthetic reveal audit failure/);
    check(true, "Audit failure prevents plaintext from being returned");
    blockAudit = false;
    await prisma.credentialRegistry.update({ where: { id: credentialId }, data: { isArchived: true } });
    await denied(() => service.revealCredentialSecret(founder.id, credentialId, { currentPassword: password }), 403, "Archived secret reveal is denied even to founders");
    await prisma.credentialRegistry.update({ where: { id: credentialId }, data: { isArchived: false } });
    await prisma.credentialAccessMember.deleteMany({ where: { credentialId, userId: employee.id } });
    await denied(() => service.revealCredentialSecret(employee.id, credentialId, { currentPassword: password }), 403, "Revoked grants are checked again before reveal");
    await prisma.user.update({ where: { id: founder.id }, data: { isActive: false } });
    await denied(() => service.revealCredentialSecret(founder.id, credentialId, { currentPassword: password }), 401, "Inactive actor state is refreshed before reveal");
    await prisma.user.update({ where: { id: founder.id }, data: { isActive: true } });
    await prisma.credentialRegistry.create({ data: { id: lockoutCredentialId, accountTitle: `${run}-lockout`, providerName: "Synthetic vault", category: "INTERNAL_TOOL", loginUsernameOrEmail: "", createdById: founder.id } });
    const concurrentFailures = await Promise.allSettled(Array.from({ length: 6 }, (_, index) =>
      service.revealCredentialSecret(founder.id, index % 2 ? credentialId : lockoutCredentialId, { currentPassword: "synthetic-wrong" })));
    check(concurrentFailures.every((result) => result.status === "rejected" && result.reason instanceof AppError && [401, 403].includes(result.reason.statusCode)), "Concurrent failed verification remains safely bounded across credential records");
    check(await prisma.activityLog.count({ where: { userId: founder.id, metadata: { path: ["operation"], equals: "CREDENTIAL_STEP_UP_FAILED" } } }) === 5, "Persistent actor-scoped lockout commits exactly five failure records under concurrency");
    await denied(() => service.revealCredentialSecret(founder.id, lockoutCredentialId, { currentPassword: password }), 403, "Five failed verifications temporarily lock secret access across operations and records");
    const audit = JSON.stringify(await prisma.activityLog.findMany({ where: { userId: { in: users.map((user) => user.id) } } }));
    check(!audit.includes(plaintext) && !audit.includes(password) && !audit.includes(encrypted.ciphertext), "Audit records contain only operation metadata, never plaintext, passwords or ciphertext");
    console.log(`Credential secret regression: ${passed} assertions passed.`);
  } finally {
    blockAudit = false;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.credentialSecret.deleteMany({ where: { credentialId } });
        await tx.credentialAccessMember.deleteMany({ where: { credentialId } });
        await tx.credentialRegistry.deleteMany({ where: { id: { in: [credentialId, lockoutCredentialId] } } });
        await tx.activityLog.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await tx.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
      });
    } finally {
      if (previousKeys === undefined) delete process.env.CREDENTIAL_ENCRYPTION_KEYS; else process.env.CREDENTIAL_ENCRYPTION_KEYS = previousKeys;
      if (previousVersion === undefined) delete process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY; else process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY = previousVersion;
      await prisma.$disconnect();
    }
  }
}

main().catch((error: unknown) => { console.error(error instanceof assert.AssertionError ? error.message : "Credential secret regression failed in the isolated environment."); process.exitCode = 1; });
