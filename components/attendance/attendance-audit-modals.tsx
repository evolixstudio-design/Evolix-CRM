"use client";

import * as React from "react";
import {TimelineCorrectionForm} from './timeline-correction-form';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Radio,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { AttendanceItem, AttendanceStatusType } from "@/types/attendance";
import { countReasonWords, MIN_ATTENDANCE_EDIT_REASON_WORDS } from "@/lib/validation/attendance";
import { formatDate } from "@/lib/utils";
import {
  ActivityColorBadges,
  LunchProgressBar,
  formatMinutesCompact,
  getStateBadge,
} from "./attendance-visuals";

function formatISTDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function EditAttendanceStatusModal({
  isOpen,
  record,
  onClose,
  onSaved,
  initialMode = 'status',
}: {
  isOpen: boolean;
  record: AttendanceItem | null;
  onClose: () => void;
  onSaved: () => void;
  initialMode?: 'status' | 'timeline';
}) {
  const [mode,setMode]=React.useState('status');
  const [status, setStatus] = React.useState<AttendanceStatusType>("PRESENT");
  const [reason, setReason] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (record && isOpen) {
      setMode(initialMode);
      setStatus(record.status);
      setReason("");
      setNotes("");
      setErrorMsg(null);
    }
  }, [record, isOpen, initialMode]);

  if (!record) return null;

  const wordCount = countReasonWords(reason);
  const isWordCountValid = wordCount >= MIN_ATTENDANCE_EDIT_REASON_WORDS;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWordCountValid) {
      setErrorMsg(`Please write at least ${MIN_ATTENDANCE_EDIT_REASON_WORDS} words explaining this change.`);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/attendance/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          reason: reason.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to update attendance status.");
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("evolix:notifications:refresh"));
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Update failed.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Correct attendance"
      description={`Updating ${record.user.name} (${formatDate(record.date)})`}
      className="max-w-lg"
    >
      <div className="mb-4 flex gap-2"><Button size="sm" variant={mode==='status'?'primary':'outline'} onClick={()=>setMode('status')}>Status</Button><Button size="sm" variant={mode==='timeline'?'primary':'outline'} onClick={()=>setMode('timeline')}>Checkout, lunch &amp; breaks</Button></div>
      {mode==='status'?      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Recorded correction with founder notifications</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Authorized exclusively for <strong>taikhum@evolix.io</strong>. Submitting notifies all 3 active founders (Taikhum, Saifuddin, Qusai) with an immutable diff link showing what changed and why.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs bg-stone-50 p-3 rounded-2xl border border-stone-200">
          <div>
            <span className="text-stone-400 block">Team Member</span>
            <span className="font-bold text-stone-900">{record.user.name}</span>
          </div>
          <div>
            <span className="text-stone-400 block">Current Status</span>
            <Badge variant="outline" className="mt-0.5 text-[10px] font-bold">
              {record.status}
            </Badge>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-stone-700 block mb-1.5">
            New Attendance Status *
          </label>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatusType)}
            options={[
              { label: "PRESENT", value: "PRESENT" },
              { label: "HALF_DAY", value: "HALF_DAY" },
              { label: "ABSENT", value: "ABSENT" },
              { label: "LEAVE", value: "LEAVE" },
            ]}
            className="text-xs rounded-xl"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-stone-700">
              Audit Justification Reason (Min {MIN_ATTENDANCE_EDIT_REASON_WORDS} words) *
            </label>
            <Badge
              variant={isWordCountValid ? "success" : "warning"}
              className="text-[10px] font-bold"
            >
              {wordCount} / {MIN_ATTENDANCE_EDIT_REASON_WORDS} words
            </Badge>
          </div>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain clearly why the status is being modified (e.g. Updated afternoon status to present after client site deployment verified by founders)..."
            className="w-full rounded-xl border border-stone-300 bg-white p-3 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            required
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-stone-600 block mb-1">
            Additional Note (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional short tag or reference..."
            className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={!isWordCountValid || isSaving}
            variant="primary"
            size="sm"
            className="font-bold"
          >
            <Edit3 className="h-3.5 w-3.5 mr-1.5" />
            {isSaving ? "Saving & Notifying Founders..." : "Save Change & Notify Founders"}
          </Button>
        </div>
      </form> : <TimelineCorrectionForm record={record} onSaved={()=>{onSaved();onClose()}}/>}
    </Modal>
  );
}

export function AttendanceAuditTrailModal({
  isOpen,
  attendanceId,
  onClose,
}: {
  isOpen: boolean;
  attendanceId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen || !attendanceId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/attendance/${attendanceId}/audit`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success || !json.data) {
          setError(json.error?.message || "Could not load audit trail.");
        } else {
          setData(json.data);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "Network error loading audit trail.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, attendanceId]);

  const record: AttendanceItem | undefined = data?.record;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Attendance Audit Trail & Breakdown"
      description={
        record
          ? `${record.user.name} (${record.user.email}) • Shift ${formatDate(record.date)}`
          : "Loading shift history..."
      }
      className="max-w-2xl"
    >
      {loading ? (
        <div className="py-10 text-center text-xs text-stone-500">
          Loading immutable audit trail...
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : record ? (
        <div className="space-y-5">
          {/* Top Summary Card */}
          <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {getStateBadge(record.currentState)}
                <Badge variant="outline" className="text-[10px] font-bold">
                  Status: {record.status}
                </Badge>
              </div>
              <div className="text-[11px] text-stone-600 font-medium">
                In: <strong>{formatISTDateTime(record.checkIn)}</strong> • Out:{" "}
                <strong>{formatISTDateTime(record.checkOut)}</strong>
              </div>
            </div>

            <ActivityColorBadges
              regularMinutes={record.regularMinutes}
              lunchMinutes={record.lunchMinutes}
              lunchOverageMinutes={record.lunchOverageMinutes}
              breakMinutes={record.breakMinutes}
              breakOverageMinutes={record.breakOverageMinutes}
              overtimeMinutes={record.overtimeMinutes}
              overtimeActiveSince={record.overtimeActiveSince}
            />

            <div>
              <span className="text-[10px] font-bold uppercase text-stone-500 block mb-1">
                Lunch Allowance Verification (60m Limit)
              </span>
              <LunchProgressBar
                usedMinutes={record.lunchMinutes}
                limitMinutes={60}
                isOngoing={record.currentState === "ON_LUNCH"}
              />
            </div>
          </div>

          {/* Manual Status Change Audit Diffs (WHO + WHAT CHANGED + WHY) */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
              <History className="h-3.5 w-3.5 text-orange-600" />
              Correction history ({data.auditLogs?.length || 0})
            </h4>

            {!data.auditLogs || data.auditLogs.length === 0 ? (
              <p className="text-xs text-stone-400 italic py-2">
                No manual status edits have been performed on this record.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.auditLogs.map((log: any) => {
                  const meta = log.metadata || {};
                  const before = meta.before || {};
                  const after = meta.after || {};
                  return (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-2xl border border-orange-200 bg-orange-50/50 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-stone-900 flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5 text-orange-600" />
                          Edited by {meta.actorName || log.actor?.name} ({meta.actorEmail || log.actor?.email})
                        </span>
                        <span className="text-[10px] font-mono text-stone-500">
                          {formatISTDateTime(log.createdAt)} IST
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-stone-500">What changed:</span>
                        <Badge variant="outline" className="text-[10px] bg-white">
                          {before.status || "?"}
                        </Badge>
                        <ArrowRight className="h-3.5 w-3.5 text-orange-500" />
                        <Badge variant="orange" className="text-[10px] font-bold">
                          {after.status || "?"}
                        </Badge>
                      </div>

                      {meta.operation!=='ATTENDANCE_STATUS_CHANGED'&&<div className="space-y-2 rounded-lg border bg-white p-3 text-xs"><p className="font-medium">{String(meta.operation||'Correction').replaceAll('_',' ').toLowerCase()}</p><p>Checkout: {formatISTDateTime(before.checkOut)} → {formatISTDateTime(after.checkOut)}</p>{['regularMinutes','lunchMinutes','breakMinutes'].map(key=><p key={key}>{key.replace('Minutes',' minutes')}: {before[key]??0} → {after[key]??0}</p>)}<details><summary className="cursor-pointer">Original and corrected intervals</summary>{['before','after'].map(side=><div key={side} className="mt-2"><p className="font-medium capitalize">{side}</p>{(meta[side]?.intervals||[]).map((i:any)=><p key={i.id}>{i.type}: {formatISTDateTime(i.startTime)} – {formatISTDateTime(i.endTime)}</p>)}</div>)}</details></div>}
                      <div className="p-2.5 rounded-xl bg-white border border-orange-100 text-xs text-stone-800">
                        <span className="text-[10px] font-bold uppercase text-stone-400 block mb-0.5">
                          Documented Reason ({meta.wordCount || countReasonWords(meta.reason || "")} words):
                        </span>
                        <p className="font-medium leading-relaxed">&ldquo;{meta.reason}&rdquo;</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Interval Breakdown Timeline (Color Coded) */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-indigo-600" />
              Shift Activity Intervals ({record.intervals?.length || 0})
            </h4>

            {!record.intervals || record.intervals.length === 0 ? (
              <p className="text-xs text-stone-400 italic">No granular intervals recorded.</p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {record.intervals.map((inv) => {
                  const colorCls =
                    inv.type === "REGULAR_WORK"
                      ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                      : inv.type === "LUNCH"
                      ? inv.isFlagged
                        ? "border-rose-300 bg-rose-50 text-rose-900"
                        : "border-amber-200 bg-amber-50/60 text-amber-900"
                      : inv.type === "BREAK"
                      ? inv.isFlagged
                        ? "border-rose-300 bg-rose-50 text-rose-900"
                        : "border-sky-200 bg-sky-50/60 text-sky-900"
                      : "border-indigo-200 bg-indigo-50/60 text-indigo-900";

                  return (
                    <div
                      key={inv.id}
                      className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${colorCls}`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 font-bold">
                          <span>{inv.type.replace("_", " ")}</span>
                          {inv.isFlagged && (
                            <Badge variant="destructive" className="text-[9px] py-0">
                              FLAGGED OVERAGE
                            </Badge>
                          )}
                        </div>
                        {inv.flagReason && (
                          <p className="text-[10px] text-rose-700 font-semibold">{inv.flagReason}</p>
                        )}
                      </div>

                      <div className="text-right text-[11px] font-mono shrink-0">
                        <div>
                          {formatISTDateTime(inv.startTime)} →{" "}
                          {inv.endTime ? formatISTDateTime(inv.endTime) : "ACTIVE"}
                        </div>
                        <div className="font-bold">
                          {inv.durationMins !== null ? formatMinutesCompact(inv.durationMins) : "Running"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scan Logs Summary */}
          {data.scanLogs && data.scanLogs.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-orange-500" />
                Verified NFC Scans ({data.scanLogs.length})
              </h4>
              <div className="space-y-1 max-h-36 overflow-y-auto text-[11px]">
                {data.scanLogs.map((s: any) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-200"
                  >
                    <span>
                      <strong>{s.tagName}</strong> ({s.action}) — {s.reason || s.status}
                    </span>
                    <span className="font-mono text-stone-500">{formatISTDateTime(s.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Close Audit Trail
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
