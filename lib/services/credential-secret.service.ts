import { Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { withSequenceRetry } from "@/lib/db/sequence";
import { credentialEncryptionConfigured, credentialEncryptionKey, encryptCredentialSecret, decryptCredentialSecret } from "@/lib/security/credential-encryption";
import { credentialSecretRevealSchema, credentialSecretStoreSchema } from "@/lib/validation/credential-secret";

async function authorize(tx: Prisma.TransactionClient, actorId: string, credentialId: string, write: boolean, secretAccess=false) {
  const actor = await tx.user.findUnique({ where: { id: actorId }, select: { id: true, role: true, isActive: true, passwordHash: true } });
  if (!actor?.isActive) throw AppError.unauthorized("An active session is required.");
  if (actor.role === "INTERN" || (write && actor.role !== "CO_FOUNDER")) throw AppError.forbidden("Secret access is restricted.");
  const credential = await tx.credentialRegistry.findFirst({
    where: { id: credentialId, isArchived: false, ...(actor.role === "CO_FOUNDER" ? {} : { authorizedUsers: { some: { userId: actor.id,...(secretAccess?{role:'OPERATOR'}:{}),OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}] } } }) },
    select: { id: true },
  });
  if (!credential) throw AppError.forbidden("Secret access is unavailable for this credential.");
  return actor;
}

async function verifyStepUp(tx: Prisma.TransactionClient, actor: { id: string; passwordHash: string | null }, credentialId: string, password: string) {
  const failures = await tx.activityLog.count({ where: {
    userId: actor.id, entityType: "CREDENTIAL", createdAt: { gte: new Date(Date.now() - 15 * 60_000) },
    metadata: { path: ["operation"], equals: "CREDENTIAL_STEP_UP_FAILED" },
  } });
  if (failures >= 5) throw AppError.forbidden("Secret verification is temporarily locked. Try again in 15 minutes.");
  if (!actor.passwordHash || !(await bcrypt.compare(password, actor.passwordHash))) {
    await tx.activityLog.create({ data: { userId: actor.id, action: "CREDENTIAL_VIEWED", entityType: "CREDENTIAL", entityId: credentialId, metadata: { operation: "CREDENTIAL_STEP_UP_FAILED" } } });
    return false;
  }
  return true;
}

export async function getCredentialSecretStatus(actorId: string, credentialId: string) {
  return prisma.$transaction(async (tx) => {
    const actor=await authorize(tx, actorId, credentialId, false);
    const secret = await tx.credentialSecret.findUnique({ where: { credentialId }, select: { credentialId: true } });
    const grant=actor.role==='CO_FOUNDER'?null:await tx.credentialAccessMember.findFirst({where:{credentialId,userId:actor.id,OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},select:{role:true,expiresAt:true}});
    const canReveal=actor.role==='CO_FOUNDER'||grant?.role==='OPERATOR';
    return { hasSecret: Boolean(secret), encryptionConfigured: credentialEncryptionConfigured(),canReveal,canManage:actor.role==='CO_FOUNDER',expiresAt:grant?.expiresAt||null,effectiveAccess:actor.role==='CO_FOUNDER'?'Manage, reveal and copy':canReveal?'Reveal and copy after password verification':'Account metadata only' };
  });
}

export async function storeCredentialSecret(actorId: string, credentialId: string, input: unknown) {
  const data = credentialSecretStoreSchema.parse(input);
  const verified = await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    const actor = await authorize(tx, actorId, credentialId, true);
    if (!(await verifyStepUp(tx, actor, credentialId, data.currentPassword))) return false;
    let key: Buffer | undefined;
    let encrypted: ReturnType<typeof encryptCredentialSecret>;
    try {
      const resolved = credentialEncryptionKey(); key = resolved.key;
      encrypted = encryptCredentialSecret(data.secret, credentialId, key, resolved.version);
    } catch { throw AppError.internal("The credential secret could not be stored securely."); } finally { key?.fill(0); }
    // Keep database failures outside the crypto catch so transaction conflicts retain their retry code.
    await tx.credentialSecret.upsert({ where: { credentialId }, create: { credentialId, ...encrypted }, update: encrypted });
    await tx.activityLog.create({ data: { userId: actor.id, action: "CREDENTIAL_UPDATED", entityType: "CREDENTIAL", entityId: credentialId, metadata: { operation: "CREDENTIAL_SECRET_STORED", keyVersion: encrypted.keyVersion } } });
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 20_000 }));
  if (!verified) throw AppError.unauthorized("Password verification failed.");
  return { stored: true };
}

export async function revealCredentialSecret(actorId: string, credentialId: string, input: unknown) {
  const data = credentialSecretRevealSchema.parse(input);
  const result = await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    const actor = await authorize(tx, actorId, credentialId, false,true);
    if (!(await verifyStepUp(tx, actor, credentialId, data.currentPassword))) return { verified: false as const };
    const encrypted = await tx.credentialSecret.findUnique({ where: { credentialId } });
    if (!encrypted) throw AppError.notFound("No encrypted secret is stored for this credential.");
    let key: Buffer | undefined;
    let secret: string;
    try {
      key = credentialEncryptionKey(encrypted.keyVersion).key;
      secret = decryptCredentialSecret(encrypted, credentialId, key);
    } catch { throw AppError.internal("The credential secret could not be revealed securely."); } finally { key?.fill(0); }
    await tx.activityLog.create({ data: { userId: actor.id, action: "CREDENTIAL_VIEWED", entityType: "CREDENTIAL", entityId: credentialId, metadata: { operation: "CREDENTIAL_SECRET_REVEALED", keyVersion: encrypted.keyVersion } } });
    return { verified: true as const, secret };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 20_000 }));
  if (!result.verified) throw AppError.unauthorized("Password verification failed.");
  return { secret: result.secret };
}
