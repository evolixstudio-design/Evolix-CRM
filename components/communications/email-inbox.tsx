"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

type Message = { id: string; fromEmail: string; fromName: string; subject: string; textBody: string; receivedAt: string; leadId: string | null;internetMessageId?:string|null;providerThreadId?:string };
type Status = { email: string; connected: boolean; state: string; encryptionConfigured: boolean; syncEnabled: boolean; lastSyncAt: string | null; hasOlder: boolean };

export function EmailInbox({ leadId,onReply }: { leadId?: string;onReply?:(message:Message)=>void }) {
  const [thread,setThread]=React.useState<{id:string;fromEmail:string;receivedAt:string;textBody:string;direction:string}[]>([]);
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [outbound, setOutbound] = React.useState<{ id: string; subject: string; textBody?: string; status: string; createdAt: string }[]>([]);
  const [status, setStatus] = React.useState<Status | null>(null);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [accessToken, setAccessToken] = React.useState("");
  const [refreshToken, setRefreshToken] = React.useState("");
  const [legacyTokens, setLegacyTokens] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState("");
  const [setupOpen, setSetupOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<Message | null>(null);
  const syncedOnOpen=React.useRef(false);

  const read = async (response: Response) => { const json = await response.json(); if (!response.ok || !json.success) throw new Error(json.error?.message || "Email request failed. Please retry."); return json; };
  const load = React.useCallback(async (cursor?: string) => {
    const query = new URLSearchParams({ ...(leadId ? { leadId } : {}), ...(cursor ? { cursor } : {}) });
    const [inbox, settings] = await Promise.all([fetch("/api/email/inbox?" + query, { cache: "no-store" }).then(read), fetch("/api/email/mailbox", { cache: "no-store" }).then(read)]);
    setMessages(previous => cursor ? [...previous, ...inbox.data.messages] : inbox.data.messages);
    setNextCursor(inbox.data.nextCursor); setStatus(settings.data);
    if (leadId) setOutbound((await read(await fetch("/api/email/messages?leadId=" + encodeURIComponent(leadId)))).messages);
  }, [leadId]);

  React.useEffect(() => { setSelected(null); setError(null); load().catch(() => setError("Could not load email history. Please retry.")); }, [load]);
  React.useEffect(()=>{if(syncedOnOpen.current||!status?.connected||!status.syncEnabled)return;syncedOnOpen.current=true;setBusy(true);fetch('/api/email/inbox',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({older:false})}).then(read).then(()=>load()).catch(e=>setError(e.message)).finally(()=>setBusy(false))},[status?.connected,status?.syncEnabled,load]);

  const run = async (action: () => Promise<void>) => { setBusy(true); setError(null); setNotice(""); try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Email request failed."); } finally { setBusy(false); } };
  const sync = (older: boolean) => run(async () => { const result = await read(await fetch("/api/email/inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ older }) })); await load(); setNotice(`${result.data.imported} new incoming email(s) imported.`); });

  return <section className="space-y-4" aria-label="Email inbox">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="font-bold">{leadId ? "Email conversation" : "Received emails"}</h2>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => load())}>Refresh email history</Button>
      <Button variant="outline" size="sm" disabled={busy || !status?.connected || !status.syncEnabled} onClick={() => sync(false)}>Sync mailbox</Button>
      {!leadId && <Button variant="outline" size="sm" onClick={() => setSetupOpen(value => !value)}>Mailbox settings</Button>}
    </div>
    {status && <p className="text-xs text-stone-500">{status.email} · {status.connected ? "Connected" : "Mailbox connection required"}{status.lastSyncAt ? " · Last sync " + new Date(status.lastSyncAt).toLocaleString() : ""}{!status.syncEnabled ? " · Sync disabled on this server" : ""}</p>}
    {error && <div role="alert" className="rounded-xl border border-red-200 p-3 text-sm text-red-700">{error}</div>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {setupOpen && <form className="space-y-3 rounded-xl border border-stone-200 p-4" onSubmit={event => { event.preventDefault(); run(async () => {
      const access = accessToken, refresh = refreshToken; setAccessToken(""); setRefreshToken("");
      await read(await fetch("/api/email/mailbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accessToken: access, ...(legacyTokens ? { refreshToken: refresh } : {}) }) }));
      await load(); setSetupOpen(false); setNotice("Mailbox connected. Use Sync mailbox to import incoming emails.");
    }); }}>
      <p className="text-sm">Open <a href="https://app.sendcorex.com/dashboard/webmail?tab=security" target="_blank" rel="noopener noreferrer" className="underline">Sendcorex mailbox settings</a>, select Read only and generate credentials. Paste the access and refresh tokens from the same pair. Only turn off access/refresh mode if your provider issued one explicitly non-expiring token. Credentials are stored encrypted and never displayed again.</p>
      {!status?.encryptionConfigured && <p className="text-sm">Server-side mailbox encryption must be configured before connecting.</p>}
      <label className="block text-sm">{legacyTokens ? "Access token" : "Mailbox API token"}<input type="password" autoComplete="off" value={accessToken} onChange={event => setAccessToken(event.target.value)} required className="block w-full rounded border p-2 bg-transparent" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={legacyTokens} onChange={event => { setLegacyTokens(event.target.checked); setRefreshToken(""); }} />Use access and refresh tokens</label>
      {legacyTokens && <label className="block text-sm">Refresh token<input type="password" autoComplete="off" value={refreshToken} onChange={event => setRefreshToken(event.target.value)} required className="block w-full rounded border p-2 bg-transparent" /></label>}
      <Button type="submit" disabled={busy || !status?.encryptionConfigured}>Connect mailbox</Button>
    </form>}
    {leadId && <div className="space-y-2"><h3 className="font-semibold">Sent through CRM</h3>{outbound.length === 0 ? <p>No outgoing email recorded for this lead.</p> : outbound.map(message => <article key={message.id} className="rounded-xl border border-stone-200 p-3"><strong>{message.subject}</strong><span className="ml-2 text-xs">{message.status}</span><p className="whitespace-pre-wrap break-words text-sm">{message.textBody}</p></article>)}</div>}
    {messages.length === 0 ? <p className="text-sm">No imported incoming emails{leadId ? " for this lead" : ""}. Connect the mailbox and sync to check for replies.</p> : <ul className="space-y-2">{messages.map(message => <li key={message.id}><button type="button" onClick={() => {setSelected(message);setThread([])}} className="w-full text-left rounded-xl border border-stone-200 p-3 hover:bg-stone-100 dark:hover:bg-stone-800"><strong className="block break-words">{message.subject || "(No subject)"}</strong><span className="block text-xs break-all">{message.fromName || message.fromEmail} · {new Date(message.receivedAt).toLocaleString()}{!message.leadId ? " · Not linked to a unique CRM lead" : ""}</span></button></li>)}</ul>}
    {selected && <article className="space-y-2 rounded-xl border border-stone-200 p-4" aria-label="Received email"><h3 className="font-bold break-words">{selected.subject}</h3><p className="text-xs break-all">From: {selected.fromEmail}</p><p className="whitespace-pre-wrap break-words text-sm">{selected.textBody || "This message has no text body."}</p><div className="flex gap-2">{onReply&&<Button size="sm" onClick={()=>onReply(selected)}>Reply</Button>}<Button size="sm" variant="outline" disabled={busy||!status?.connected||!status.syncEnabled} onClick={()=>void run(async()=>{const r=await fetch('/api/email/inbox/thread?messageId='+selected.id,{cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not load conversation.');setThread(j.data)})}>Open conversation</Button></div><ol className="space-y-3">{thread.map(m=><li key={m.id} className="rounded border p-3"><p className="break-all text-xs">{m.direction} · {m.fromEmail} · {new Date(m.receivedAt).toLocaleString()}</p><p className="whitespace-pre-wrap break-words text-sm">{m.textBody}</p></li>)}</ol></article>}
    {nextCursor && <Button disabled={busy} variant="outline" onClick={() => run(() => load(nextCursor))}>More imported emails</Button>}
    {status?.hasOlder && <Button disabled={busy || !status.connected || !status.syncEnabled} variant="outline" onClick={() => sync(true)}>Import older emails</Button>}
  </section>;
}
