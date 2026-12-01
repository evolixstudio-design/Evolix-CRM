import { z } from "zod";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

const envelope = z.object({ type: z.string(), code: z.string().optional(), data: z.unknown().optional(), results: z.array(z.object({ type: z.string(), code: z.string().optional(), data: z.unknown().optional() })).optional() });
const tokens = z.object({ token: z.string().min(16).max(8192), refresh_token: z.string().min(16).max(8192), expires_at: z.iso.datetime({ offset: true }), refresh_expires_at: z.iso.datetime({ offset: true }) });
export type MailboxTokens = z.infer<typeof tokens>;
export const mailboxMessageSchema = z.object({
  message_uid: z.string().min(1).max(512), thread_id: z.string().max(512),
  message_id: z.string().max(1000).optional(), from_email: z.email().transform(value => value.toLowerCase()),
  from_name: z.string().max(500).optional().default(""), subject: z.string().max(2000).default(""),
  received_at: z.iso.datetime({ offset: true }), to: z.array(z.object({ email: z.email() })).max(100).default([]),
  folders: z.array(z.string()).optional(), body: z.object({ text: z.string().max(200000).optional().nullable(), html: z.string().max(200000).optional().nullable() }).optional(),
});

export class MailboxProviderError extends Error {
  constructor(public code: string) { super("Mailbox request failed. Reconnect or retry shortly."); }
}

async function request(path: "/v1" | "/v1/token/refresh", body: unknown, token?: string) {
  try {
    const response = await fetch("https://g.sendcorex.com" + path, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10000), cache: "no-store",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}) }, body: JSON.stringify(body),
    });
    const result = envelope.parse(await readBoundedJson(response, 4 * 1024 * 1024));
    if (!response.ok || result.type !== "SUCCESS") throw new MailboxProviderError(result.code === "TOKEN_EXPIRED" ? "TOKEN_EXPIRED" : result.code === "INVALID_TOKEN" ? "INVALID_TOKEN" : response.status === 429 ? "RATE_LIMITED" : "PROVIDER_ERROR");
    return result;
  } catch (error) { if (error instanceof MailboxProviderError) throw error; throw new MailboxProviderError("PROVIDER_ERROR"); }
}

export async function mailboxCommand(token: string, command: "whoami" | "list_messages" | "get_messages" | "search" | "reply" | "get_thread", args: Record<string, unknown> = {}): Promise<unknown> {
  const result = await request("/v1", { commands: [{ command, args }] }, token);
  const entry = result.results?.[0];
  if (!entry || entry.type !== "SUCCESS") throw new MailboxProviderError(entry?.code === "TOKEN_EXPIRED" ? "TOKEN_EXPIRED" : "PROVIDER_ERROR");
  return entry.data;
}

// Refresh is deliberately never retried: each refresh token is single-use.
export async function refreshMailboxTokens(refresh: string): Promise<MailboxTokens> {
  return tokens.parse((await request("/v1/token/refresh", { refresh_token: refresh })).data);
}
