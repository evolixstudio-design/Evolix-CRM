"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { NativeBackupOverview } from "@/types/native-backup";

const displayTime = (value: string | null) => value
  ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Not reported";

export function NativeBackupPanel() {
  const [overview, setOverview] = React.useState<NativeBackupOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const active = React.useRef(true);
  const controller = React.useRef<AbortController | null>(null);
  const confirmationId = React.useId();

  const load = React.useCallback(async () => {
    if (!active.current) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/backup/native", { signal: current.signal, cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Native recovery status could not be loaded.");
      if (!current.signal.aborted && active.current) setOverview(result.data);
    } catch (failure) {
      if (!current.signal.aborted && active.current) setError(failure instanceof Error ? failure.message : "Native recovery status is unavailable.");
    } finally {
      if (!current.signal.aborted && active.current) setLoading(false);
    }
  }, []);
  React.useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; controller.current?.abort(); };
  }, [load]);

  const perform = async (recoveryPointId?: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/backup/native", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recoveryPointId
          ? { action: "PREPARE_REHEARSAL", recoveryPointId, confirmation: "ISOLATED_BRANCH_ONLY" }
          : { action: "CREATE_RECOVERY_POINT" }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "The provider outcome may be unknown. Refresh history before retrying.");
      if (!active.current) return;
      setNotice(recoveryPointId
        ? "An isolated rehearsal branch was requested. Provider readiness and external schema/data checks must finish before recovery can be accepted."
        : "A native recovery point was requested. Refresh its provider status; this does not verify database contents.");
      await load();
    } catch (failure) {
      if (active.current) setError(failure instanceof Error ? failure.message : "Request failed. Refresh history before retrying.");
    } finally { if (active.current) setBusy(false); }
  };

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">Native database recovery</h2>
          <p className="mt-1 text-sm text-slate-600">Create Neon recovery branches and prepare isolated recovery checks. Production cutover is unavailable here.</p>
        </div>
        <Button type="button" variant="outline" disabled={loading || busy} onClick={() => void load()} className="min-h-11">Refresh recovery status</Button>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
      {loading && <p role="status" className="text-sm text-slate-600">Loading native recovery status…</p>}
      {overview && !overview.configured && <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">Native recovery is not configured</p>
        <p className="mt-1">A deployment administrator must configure these server-only settings: {overview.missingConfiguration.join(", ")}. Never enter a provider key in this page.</p>
      </div>}
      {overview?.configured && <>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">Configured source branch</dt><dd className="break-all font-mono">{overview.sourceBranchId}</dd></div>
          <div><dt className="text-slate-500">Latest provider-ready point created (IST)</dt><dd>{displayTime(overview.latestReadyAt)}</dd></div>
          <div><dt className="text-slate-500">Creation-age monitoring threshold</dt><dd>{overview.maximumAgeHours} hours · {overview.health.replace(/_/g, " ").toLowerCase()}</dd></div>
          <div><dt className="text-slate-500">Monitoring</dt><dd>{!overview.monitoring.enabled ? "Disabled" : overview.monitoring.runnerSecretConfigured ? "Enabled; external scheduler unverified" : "Enabled but runner secret missing"}</dd></div>
        </dl>
        {overview.historyIncomplete && <p className="text-sm text-amber-800">History is limited to the first 300 provider branches. Monitoring cannot establish completeness from this response.</p>}
      </>}
      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={!overview?.configured || loading || busy} onClick={() => void perform()} className="min-h-11">{busy ? "Request in progress…" : "Create native recovery point"}</Button>
      </div>
      <p className="text-sm text-slate-600">Provider-ready means Neon reports a branch ready. Catalog, data integrity and application recovery are <strong>not verified</strong>. No compute endpoint is created; an authorized runner must provision isolated compute and retain its validation evidence.</p>
      <label htmlFor={confirmationId} className="flex items-start gap-2 text-sm">
        <input id={confirmationId} type="checkbox" className="mt-1 h-4 w-4" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        I understand rehearsal preparation creates another isolated branch and never replaces the configured source or promotes it to production.
      </label>
      {overview?.configured && (overview.history.length ? <ul className="space-y-3" aria-label="Native recovery history">
        {overview.history.map((point) => <li key={point.id} className="space-y-2 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-all font-medium">{point.kind === "RECOVERY_POINT" ? "Recovery point" : "Rehearsal branch"} · {point.id}</span>
            <Badge variant="outline">{point.providerReady ? "Provider ready" : `Provider ${point.providerState}`}</Badge>
          </div>
          <p>Created (IST): {displayTime(point.createdAt)} · Catalog verification: not run</p>
          <p className="break-all text-slate-600">Source data timestamp: {displayTime(point.sourceTimestamp)} · Source LSN: {point.sourceLsn || "Not reported"}</p>
          <p className="text-slate-600">Logical size: {point.logicalSizeBytes === null ? "Not reported" : `${point.logicalSizeBytes.toLocaleString()} bytes`} · Expiration: {displayTime(point.expiresAt)}</p>
          {point.kind === "RECOVERY_POINT" && <Button type="button" variant="outline" disabled={!confirmed || !point.providerReady || busy || loading} onClick={() => void perform(point.id)} className="min-h-11 max-w-full h-auto whitespace-normal text-left">Prepare isolated rehearsal for {point.id}</Button>}
        </li>)}
      </ul> : <p className="text-sm text-slate-600">No managed recovery points were found for this source. Older/manual backups remain in the Neon Console.</p>)}
      <p className="text-xs text-slate-500">No automatic point creation or deletion is enabled. Provider history retention, failure history, off-provider export encryption, RPO/RTO and restore acceptance require separate configuration and evidence. Monitoring only reports point creation age; its external scheduler and alerts are not verified here.</p>
    </Card>
  );
}
