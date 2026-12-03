"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CredentialSecretPanel({ credentialId, isOpen, isCoFounder, isArchived }: {
  credentialId: string; isOpen: boolean; isCoFounder: boolean; isArchived: boolean;
}) {
  const [status, setStatus] = React.useState<{ hasSecret: boolean; encryptionConfigured: boolean;canReveal?:boolean;effectiveAccess?:string;expiresAt?:string|null } | null>(null);
  const [password, setPassword] = React.useState("");
  const [newSecret, setNewSecret] = React.useState("");
  const [revealed, setRevealed] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const generation = React.useRef(0);
  const request = React.useRef<AbortController | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldId = React.useId();
  const clearSensitive = React.useCallback(() => {
    generation.current++;
    request.current?.abort();
    request.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPassword(""); setNewSecret(""); setRevealed(""); setBusy(false);
  }, []);

  React.useEffect(() => {
    clearSensitive(); setStatus(null); setMessage(null);
    if (!isOpen || isArchived) return;
    const controller = new AbortController();
    fetch(`/api/credentials/${credentialId}/secret`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error("Encrypted secret access is unavailable.");
        if (!controller.signal.aborted) setStatus(result.data);
      }).catch((error) => { if (error.name !== "AbortError") setMessage("Encrypted secret access is unavailable."); });
    return () => { controller.abort(); clearSensitive(); };
  }, [credentialId, isOpen, isArchived, clearSensitive]);

  React.useEffect(() => {
    const onHidden = () => { if (document.visibilityState !== "visible") clearSensitive(); };
    window.addEventListener("blur", clearSensitive);
    document.addEventListener("visibilitychange", onHidden);
    return () => { window.removeEventListener("blur", clearSensitive); document.removeEventListener("visibilitychange", onHidden); };
  }, [clearSensitive]);

  const submit = async (action: "store" | "reveal") => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const currentGeneration = ++generation.current;
    const controller = new AbortController(); request.current = controller;
    const body = action === "store" ? { currentPassword: password, secret: newSecret } : { currentPassword: password };
    setPassword(""); setNewSecret(""); setRevealed(""); setMessage(null); setBusy(true);
    try {
      const response = await fetch(`/api/credentials/${credentialId}/secret`, {
        method: action === "store" ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal, cache: "no-store",
      });
      const result = await response.json();
      if (generation.current !== currentGeneration || controller.signal.aborted) return;
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Secret operation failed.");
      if (action === "store") {
        setStatus(previous=>({...previous,hasSecret: true, encryptionConfigured: true,canReveal:true})); setMessage("Encrypted secret saved.");
      } else {
        setRevealed(result.data.secret);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(clearSensitive, 30_000);
      }
    } catch (error) {
      if (!controller.signal.aborted && generation.current === currentGeneration) setMessage(error instanceof Error ? error.message : "Secret operation failed.");
    } finally {
      if (generation.current === currentGeneration) setBusy(false);
      if (request.current === controller) request.current = null;
      body.currentPassword = "";
      if ("secret" in body) body.secret = "";
    }
  };

  if (isArchived) return <p className="text-sm text-muted-foreground">Encrypted secrets cannot be accessed for archived credentials.</p>;
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label="Encrypted credential secret">
      <h3 className="text-sm font-semibold">Encrypted password or API secret</h3>
      {status&&<p className="rounded-lg bg-stone-50 p-3 text-sm"><strong>Effective access:</strong> {status.effectiveAccess}{status.expiresAt&&<> · Expires {new Date(status.expiresAt).toLocaleString()}</>}. Provider login permissions are managed by the provider.</p>}
      <p className="text-xs text-muted-foreground">Stored separately with authenticated encryption. External vault references remain available. Each reveal or replacement requires your current account password and is audited.</p>
      <p className="font-mono text-sm" aria-label="Secret masked">{status?.hasSecret ? "••••••••••••" : "No encrypted secret stored"}</p>
      {status && !status.encryptionConfigured && <p role="status" className="text-xs text-amber-800">Encryption keys are not configured. The founder must configure the versioned server keyring before this feature can be used.</p>}
      {status?.encryptionConfigured && status.canReveal && (
        <>
          <label htmlFor={`${fieldId}-password`} className="block text-xs font-medium">Your current account password</label>
          <p className="text-xs text-muted-foreground">Purpose: access this account for assigned work. Reveal lasts 30 seconds; leaving this window hides it immediately.</p>
          <Input id={`${fieldId}-password`} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} maxLength={1024} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy || !password || !status.hasSecret} onClick={() => void submit("reveal")}>{busy ? "Verifying…" : "Reveal for 30 seconds"}</Button>
            <Button type="button" size="sm" variant="outline" disabled={!revealed} onClick={async () => {
              try { const permission=await fetch(`/api/credentials/${credentialId}/secret`,{cache:'no-store'});const latest=await permission.json();if(!permission.ok||!latest.data?.canReveal){clearSensitive();throw Error('Secret permission changed. Reopen the account.');}await navigator.clipboard.writeText(revealed);const audit=await fetch(`/api/credentials/${credentialId}/history`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'COPY_REPORTED'})});setMessage(audit.ok?'Secret copied and copy event recorded. Clear your clipboard when finished.':'Secret copied, but the access event could not be confirmed.'); }
              catch { setMessage("Clipboard access failed. The secret remains available until it is hidden."); }
            }}>Copy revealed secret</Button>
            <Button type="button" size="sm" variant="outline" disabled={!revealed} onClick={clearSensitive}>Hide now</Button>
          </div>
          {revealed && <pre role="status" aria-label="Revealed credential secret" className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border p-3 text-xs">{revealed}</pre>}
          {isCoFounder && (
            <div className="space-y-2 border-t border-border pt-3">
              <label htmlFor={`${fieldId}-new-secret`} className="block text-xs font-medium">{status.hasSecret ? "Replacement secret" : "New secret"}</label>
              <Input id={`${fieldId}-new-secret`} type="password" autoComplete="off" spellCheck={false} value={newSecret} onChange={(event) => setNewSecret(event.target.value)} maxLength={16384} disabled={busy} />
              <Button type="button" size="sm" variant="outline" disabled={busy || !password || !newSecret} onClick={() => void submit("store")}>{status.hasSecret ? "Replace encrypted secret" : "Store encrypted secret"}</Button>
            </div>
          )}
        </>
      )}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
      <p className="text-xs text-muted-foreground">Revealed values and password inputs clear on expiry, tab hiding, window blur, close or credential change. Copied clipboard contents remain under your control.</p>
    </section>
  );
}
