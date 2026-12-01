import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { credentialEncryptionConfigured, credentialEncryptionKey, encryptCredentialSecret, decryptCredentialSecret } from "@/lib/security/credential-encryption";
import { mailboxCommand, MailboxProviderError, mailboxMessageSchema, refreshMailboxTokens, MailboxTokens } from "./mailbox.client";

const sealedSchema = z.object({ keyVersion: z.string(), ciphertext: z.string(), iv: z.string(), authTag: z.string() });
const storedTokens = z.object({ token: z.string().min(16), refresh_token: z.string().min(16).optional(), expires_at: z.string().optional(), refresh_expires_at: z.string().optional() });
export const connectMailboxSchema = z.object({ accessToken: z.string().trim().min(16).max(8192), refreshToken: z.preprocess(value => value === "" ? undefined : value, z.string().trim().min(16).max(8192).optional()) }).strict();
const mailboxEmail = () => z.email().parse(process.env.SENDCOREX_FROM_EMAIL || "hello@outreach.evolix-studio.in").toLowerCase();

function seal(value: z.infer<typeof storedTokens>, id: string) {
  const { key, version } = credentialEncryptionKey();
  try { return { ...encryptCredentialSecret(JSON.stringify(value), id, key, version) }; } finally { key.fill(0); }
}
function unseal(value: unknown, id: string) {
  const sealed = sealedSchema.parse(value);
  const { key } = credentialEncryptionKey(sealed.keyVersion);
  try { return storedTokens.parse(JSON.parse(decryptCredentialSecret(sealed, id, key))); } finally { key.fill(0); }
}

async function verifyIdentity(token: string) {
  const identity = z.object({ mailbox: z.object({ email: z.email() }), token: z.object({ expires_at: z.iso.datetime({ offset: true }).nullable().optional() }).optional() }).parse(await mailboxCommand(token, "whoami"));
  if (identity.mailbox.email.toLowerCase() !== mailboxEmail()) throw AppError.badRequest("These tokens belong to a different mailbox.");
  return identity;
}

export async function mailboxStatus() {
  const mailbox = await prisma.emailMailbox.findUnique({ where: { email: mailboxEmail() }, select: { connectionState: true, lastSyncAt: true, cursor: true } });
  return { email: mailboxEmail(), encryptionConfigured: credentialEncryptionConfigured(), connected: mailbox?.connectionState === "CONNECTED", state: mailbox?.connectionState || "NOT_CONNECTED", syncEnabled: process.env.SENDCOREX_INBOX_ENABLED === "true", lastSyncAt: mailbox?.lastSyncAt || null, hasOlder: Boolean(mailbox?.cursor) };
}

async function saveRotation(id: string, nonce: string, pair: MailboxTokens) {
  const encryptedTokens = seal(pair, id);
  // Only retry persistence of the already-returned pair, never the provider refresh.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const saved = await prisma.emailMailbox.updateMany({ where: { id, refreshNonce: nonce, connectionState: "REFRESHING" }, data: { encryptedTokens, connectionState: "CONNECTED", refreshNonce: null } });
      if (saved.count !== 1) throw AppError.conflict("Mailbox settings changed. Reconnect the mailbox.");
      return pair;
    } catch (error) { if (attempt === 2 || error instanceof AppError) throw error; }
  }
  throw AppError.serviceUnavailable("Reconnect the mailbox before syncing again.");
}

export async function connectMailbox(raw: unknown) {
  const input = connectMailboxSchema.parse(raw);
  if (!credentialEncryptionConfigured()) throw AppError.serviceUnavailable("Mailbox encryption must be configured on the server first.");
  const identity = await verifyIdentity(input.accessToken);
  if (!input.refreshToken && identity.token?.expires_at !== null) throw AppError.badRequest("This access token needs its matching refresh token. Use access/refresh mode and provide both.");
  const nonce = randomUUID();
  const mailbox = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"email_mailbox_" + mailboxEmail()}))`;
    const existing = await tx.emailMailbox.findUnique({ where: { email: mailboxEmail() } });
    if (existing?.connectionState === "REFRESHING" && Date.now() - existing.updatedAt.getTime() < 30000) throw AppError.conflict("A mailbox refresh is already in progress. Retry reconnecting shortly.");
    const id = existing?.id || randomUUID();
    const data = { encryptedTokens: seal({ token: input.accessToken, ...(input.refreshToken ? { refresh_token: input.refreshToken } : {}) }, id), connectionState: input.refreshToken ? "REFRESHING" : "CONNECTED", refreshNonce: input.refreshToken ? nonce : null };
    return tx.emailMailbox.upsert({ where: { email: mailboxEmail() }, create: { id, email: mailboxEmail(), ...data }, update: data });
  });
  if (!input.refreshToken) return mailboxStatus();
  try {
    const pair = await refreshMailboxTokens(input.refreshToken);
    await verifyIdentity(pair.token);
    await saveRotation(mailbox.id, nonce, pair);
  } catch {
    // A committed lease prevents reuse of an old single-use refresh token after crashes.
    await prisma.emailMailbox.updateMany({ where: { id: mailbox.id, refreshNonce: nonce }, data: { connectionState: "RECONNECT_REQUIRED" } });
    throw AppError.serviceUnavailable("Mailbox connection could not finish. Generate a new token pair and reconnect.");
  }
  return mailboxStatus();
}

async function commandWithRefresh(command: "list_messages" | "get_messages" | "search" | "reply" | "get_thread", args: Record<string, unknown>) {
  const mailbox = await prisma.emailMailbox.findUnique({ where: { email: mailboxEmail() } });
  if (!mailbox || mailbox.connectionState !== "CONNECTED") throw AppError.badRequest("Connect the mailbox before syncing.");
  const current = unseal(mailbox.encryptedTokens, mailbox.id);
  try { return await mailboxCommand(current.token, command, args); }
  catch (error) {
    if (error instanceof MailboxProviderError && ["TOKEN_EXPIRED", "INVALID_TOKEN"].includes(error.code) && !current.refresh_token) {
      await prisma.emailMailbox.updateMany({ where: { id: mailbox.id, updatedAt: mailbox.updatedAt }, data: { connectionState: "RECONNECT_REQUIRED" } });
      throw AppError.badRequest("The mailbox API token expired or was revoked. Reconnect with a new token.");
    }
    if (!(error instanceof MailboxProviderError) || error.code !== "TOKEN_EXPIRED") throw error;
    const lease = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"email_mailbox_" + mailboxEmail()}))`;
      const latest = await tx.emailMailbox.findUniqueOrThrow({ where: { id: mailbox.id } });
      if (latest.connectionState !== "CONNECTED") throw AppError.conflict("Mailbox refresh in progress or reconnect required. Retry shortly.");
      const pair = unseal(latest.encryptedTokens, latest.id);
      if (pair.token !== current.token) return { pair, nonce: null };
      if (!pair.refresh_token) throw AppError.badRequest("Reconnect this mailbox with a new API token.");
      const nonce = randomUUID();
      await tx.emailMailbox.update({ where: { id: mailbox.id }, data: { connectionState: "REFRESHING", refreshNonce: nonce } });
      return { pair, nonce };
    });
    let pair = lease.pair;
    if (lease.nonce) {
      if (!pair.refresh_token) throw AppError.badRequest("Reconnect this mailbox with a new API token.");
      try { pair = await saveRotation(mailbox.id, lease.nonce, await refreshMailboxTokens(pair.refresh_token)); }
      catch { throw AppError.serviceUnavailable("Mailbox refresh needs review. Reconnect before syncing again."); }
    }
    return mailboxCommand(pair.token, command, args);
  }
}

export async function replyInMailbox(actorId:string,inboxId:string,html:string) {
  if(process.env.SENDCOREX_INBOX_ENABLED!=='true'||process.env.SENDCOREX_SEND_ENABLED!=='true')throw AppError.forbidden('Mailbox replies are disabled on this server.');
  const actor=await prisma.user.findUnique({where:{id:actorId},select:{isActive:true,role:true}});
  if(!actor?.isActive||actor.role!=='CO_FOUNDER')throw AppError.forbidden('Founder mailbox access is required.');
  const source=await prisma.emailInboxMessage.findFirst({where:{id:inboxId,mailbox:{email:mailboxEmail()}}});
  if(!source)throw AppError.notFound('Original mailbox message is unavailable.');
  // The mailbox reply API has no documented idempotency key. The caller reserves once and never automatically replays an uncertain reply.
  const result=z.object({message_uid:z.string().min(1).max(512),thread_id:z.string().min(1).max(512),message_id:z.string().max(1000).optional(),queued:z.literal(true)}).parse(await commandWithRefresh('reply',{id:source.providerUid,html}));
  return {id:'mailbox:'+result.message_uid,threadId:result.thread_id,internetMessageId:result.message_id};
}

export async function getMailboxThread(actorId:string,inboxId:string) {
  if(process.env.SENDCOREX_INBOX_ENABLED!=='true')throw AppError.forbidden('Mailbox sync is disabled on this server.');
  const actor=await prisma.user.findUnique({where:{id:actorId},select:{isActive:true,role:true}});
  if(!actor?.isActive||actor.role!=='CO_FOUNDER')throw AppError.forbidden('Founder mailbox access is required.');
  const source=await prisma.emailInboxMessage.findFirst({where:{id:inboxId,mailbox:{email:mailboxEmail()}}});
  if(!source)throw AppError.notFound('Original mailbox message is unavailable.');
  const result=z.object({messages:z.array(mailboxMessageSchema.extend({thread_id:z.string().max(512).default(source.providerThreadId),direction:z.enum(['inbound','outbound']).optional()})).max(200)}).parse(await commandWithRefresh('get_thread',{id:source.providerUid,include_body:true}));
  return result.messages.map(message=>({id:message.message_uid,fromEmail:message.from_email,fromName:message.from_name,subject:message.subject,receivedAt:message.received_at,direction:message.direction||'inbound',textBody:mailboxBodyText(message.body)}));
}

export function mailboxBodyText(body: { text?: string | null; html?: string | null } | undefined): string {
  if (body?.text) return body.text;
  return (body?.html || "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<\/?(?:p|div|br)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/&amp;/gi, "&").trim();
}

export async function syncMailbox(userId: string, older = false) {
  if (process.env.SENDCOREX_INBOX_ENABLED !== "true") throw AppError.forbidden("Mailbox sync is disabled on this server.");
  const mailbox = await prisma.emailMailbox.findUnique({ where: { email: mailboxEmail() } });
  if (!mailbox) throw AppError.badRequest("Connect the mailbox first.");
  const controlled = process.env.APP_ENV !== "production";
  const approved = (process.env.SENDCOREX_TEST_RECIPIENTS || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  if (controlled && (approved.length !== 1 || !z.email().safeParse(approved[0]).success)) throw AppError.forbidden("One approved test correspondent must be configured.");
  if (older && !mailbox.cursor) return { imported: 0, hasMore: false };
  const pagination = { limit: 25, ...(older && mailbox.cursor ? { cursor: mailbox.cursor } : {}) };
  const raw = await commandWithRefresh(controlled ? "search" : "list_messages", controlled ? { query: approved[0], field: "from", ...pagination } : { folder: "INBOX", ...pagination });
  const listing = z.object({ messages: z.array(z.object({ message_uid: z.string().min(1).max(512), from_email: z.email() })).max(100), has_more: z.boolean(), next_cursor: z.string().max(8192).nullable().optional() }).parse(raw);
  const ids = listing.messages.filter(value => !controlled || value.from_email.toLowerCase() === approved[0]).map(value => value.message_uid);
  let imported = 0;
  if (ids.length) {
    const detail = z.object({ messages: z.array(mailboxMessageSchema).max(100) }).parse(await commandWithRefresh("get_messages", { ids, include: ["body"] }));
    for (const message of detail.messages) {
      if (!ids.includes(message.message_uid) || (controlled && message.from_email !== approved[0]) || !message.to.some(to => to.email.toLowerCase() === mailbox.email) || (message.folders && !message.folders.includes("INBOX"))) continue;
      imported += await prisma.$transaction(async tx => {
        const actor = await tx.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } });
        if (!actor?.isActive || actor.role !== "CO_FOUNDER") throw AppError.forbidden("Founder access is required.");
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"email_import_" + mailbox.id + message.message_uid}))`;
        if (await tx.emailInboxMessage.findUnique({ where: { mailboxId_providerUid: { mailboxId: mailbox.id, providerUid: message.message_uid } } })) return 0;
        const [leads,otherBusinesses,otherContacts]=await Promise.all([
          tx.lead.findMany({where:{email:{equals:message.from_email,mode:'insensitive'},isArchived:false},select:{id:true},take:2}),
          tx.client.count({where:{email:{equals:message.from_email,mode:'insensitive'},isArchived:false}}),
          tx.contact.count({where:{email:{equals:message.from_email,mode:'insensitive'}}})
        ]);
        // Ambiguous contacts stay unlinked; never guess which lead owns a reply.
        const leadId = leads.length === 1 && !otherBusinesses && !otherContacts ? leads[0].id : null;
        const saved = await tx.emailInboxMessage.create({ data: { mailboxId: mailbox.id, providerUid: message.message_uid, providerThreadId: message.thread_id, internetMessageId: message.message_id, fromEmail: message.from_email, fromName: message.from_name, subject: message.subject, textBody: mailboxBodyText(message.body), receivedAt: new Date(message.received_at), leadId } });
        if (leadId) await tx.leadActivity.create({ data: { leadId, userId, type: "EMAIL", content: "Incoming email: " + message.subject, metadata: { direction: "INBOUND", inboxMessageId: saved.id, providerUid: message.message_uid } } });
        return 1;
      });
    }
  }
  await prisma.emailMailbox.update({ where: { id: mailbox.id }, data: { lastSyncAt: new Date(), cursor: listing.has_more ? listing.next_cursor || null : null } });
  return { imported, hasMore: Boolean(listing.has_more && listing.next_cursor) };
}

export async function listInbox(params: { leadId?: string; cursor?: string }) {
  return prisma.emailInboxMessage.findMany({ where: { ...(params.leadId ? { leadId: params.leadId } : {}), mailbox: { email: mailboxEmail() } }, orderBy: [{ receivedAt: "desc" }, { id: "desc" }], take: 26, ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}), select: { id: true, fromEmail: true, fromName: true, subject: true, textBody: true, receivedAt: true, leadId: true,internetMessageId:true,providerThreadId:true } });
}
