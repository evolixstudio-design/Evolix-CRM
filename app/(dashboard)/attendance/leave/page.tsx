"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LeaveRequestPreview } from "@/components/attendance/leave-request-preview";
import type { LeaveCategory, LeaveRequestItem, LeaveRequestList } from "@/types/leave";
import type { AuthUser } from "@/types";

const categories = [{ value: "PAID", label: "Paid leave" }, { value: "UNPAID", label: "Unpaid leave" }, { value: "CASUAL", label: "Casual leave" }, { value: "SICK", label: "Sick leave" }];
const statuses = [{ value: "", label: "All statuses" }, ...["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(value => ({ value, label: value.charAt(0) + value.slice(1).toLowerCase() }))];
const emptyForm = { startDate: "", endDate: "", type: "" as LeaveCategory | "", duration: "FULL_DAY", reason: "" };
const formatDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
async function readResponse(response: Response) {
  const json = await response.json();
  if (!response.ok || !json.success) {
    const fields = Object.values(json.error?.fields ?? {}).flat();
    throw new Error([json.error?.message ?? "The request could not be completed.", ...fields].join(" "));
  }
  return json.data;
}

export default function LeavePage() {
  const [user, setUser] = React.useState<Pick<AuthUser, "id" | "role"> | null>(null);
  const [form, setForm] = React.useState(emptyForm);
  const [data, setData] = React.useState<LeaveRequestList>({ records: [], total: 0, page: 1, totalPages: 1 });
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("PENDING");
  const [refresh, setRefresh] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [selected, setSelected] = React.useState<LeaveRequestItem | null>(null);
  const [mode, setMode] = React.useState<"REVIEW" | "CANCEL_APPROVAL">("REVIEW");
  const [decision, setDecision] = React.useState("");
  const [finalType, setFinalType] = React.useState<LeaveCategory | "">("");
  const [reviewNotes, setReviewNotes] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const reviewHeading = React.useRef<HTMLHeadingElement>(null);
  const listHeading = React.useRef<HTMLHeadingElement>(null);
  const founder = user?.role === "CO_FOUNDER";

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { signal: controller.signal, cache: "no-store" }).then(readResponse).then(setUser).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: "20", ...(status ? { status } : {}) });
    fetch(`/api/leave?${params}`, { signal: controller.signal, cache: "no-store" }).then(readResponse).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, status, refresh]);

  React.useEffect(() => { if (selected) reviewHeading.current?.focus(); }, [selected]);
  React.useEffect(() => {
    if (loading || !selected) return;
    const current = data.records.find(request => request.id === selected.id);
    if (!current || current.status !== selected.status) {
      setSelected(null); setReviewNotes(""); setNotice("This request changed. Review its latest status below.");
      requestAnimationFrame(() => listHeading.current?.focus());
    }
  }, [data.records, loading, selected]);

  const openReview = (request: LeaveRequestItem, nextMode: "REVIEW" | "CANCEL_APPROVAL") => {
    setSelected(request); setMode(nextMode); setDecision(""); setFinalType(""); setReviewNotes(""); setConfirmed(false); setError(""); setNotice("");
  };
  const closeReview = () => { setSelected(null); setReviewNotes(""); setFinalType(""); setDecision(""); setConfirmed(false); if (selected) requestAnimationFrame(() => listHeading.current?.focus()); };
  const mutate = async (request: LeaveRequestItem, body: unknown) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const updated: LeaveRequestItem = await readResponse(await fetch(`/api/leave/${request.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
      setNotice(`Request ${updated.status.toLowerCase()}.`); closeReview(); setRefresh(value => value + 1);
      requestAnimationFrame(() => listHeading.current?.focus());
    } catch (err) { setError(err instanceof Error ? err.message : "The review could not be saved."); }
    finally { setBusy(false); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await readResponse(await fetch("/api/leave", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }));
      setForm(emptyForm); setPage(1); setStatus(""); setRefresh(value => value + 1); setNotice("Request submitted for founder review.");
    } catch (err) { setError(err instanceof Error ? err.message : "The leave request could not be submitted."); }
    finally { setBusy(false); }
  };
  const submitReview = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const body = mode === "CANCEL_APPROVAL" ? { action: mode, reviewNotes, confirmedPayrollImpact: confirmed } : decision === "APPROVE" ? { action: decision, type: finalType, reviewNotes, confirmedPayrollImpact: confirmed } : { action: decision, reviewNotes };
    void mutate(selected, body);
  };

  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
      <div><h1 className="text-2xl font-bold text-stone-900">Leave requests</h1><p className="mt-1 text-sm text-stone-600">Request time off and follow the review of your dates.</p></div>
      <Link href="/attendance" className="inline-flex min-h-[44px] items-center rounded-xl border border-stone-200 px-4 text-sm font-medium text-stone-700 hover:bg-stone-50">Back to attendance</Link>
    </header>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-6" aria-labelledby="new-leave-heading">
      <h2 id="new-leave-heading" className="text-lg font-semibold text-stone-900">Request leave</h2>
      <p className="mt-1 text-sm text-stone-600">A request does not change pay until a founder reviews it. Full-day ranges include every calendar date shown.</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <legend className="sr-only">Your requested leave dates and category</legend>
          <Input label="First day" type="date" min="2020-01-01" max="2050-12-31" required value={form.startDate} onChange={event => setForm({ ...form, startDate: event.target.value })} className="min-h-[44px] min-w-0" />
          <Input label="Last day" type="date" min={form.startDate || "2020-01-01"} max="2050-12-31" required value={form.endDate} onChange={event => setForm({ ...form, endDate: event.target.value })} className="min-h-[44px] min-w-0" />
          <Select label="Requested category" placeholder="Choose a category" required options={categories} value={form.type} onChange={event => setForm({ ...form, type: event.target.value as LeaveCategory })} className="min-h-[44px]" />
          <Select label="Duration" options={[{ value: "FULL_DAY", label: "Full days" }, { value: "HALF_DAY", label: "One half day" }]} value={form.duration} onChange={event => setForm({ ...form, duration: event.target.value })} className="min-h-[44px]" />
          <div className="space-y-1.5 sm:col-span-2"><label htmlFor="leave-reason" className="text-xs font-medium text-stone-700">Reason</label><textarea id="leave-reason" required minLength={5} maxLength={2000} rows={3} value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })} className="w-full rounded-lg border border-stone-300 p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700" /></div>
        </fieldset>
        <LeaveRequestPreview startDate={form.startDate} endDate={form.endDate} duration={form.duration} />
        {form.duration === "HALF_DAY" && <p className="text-sm text-stone-600">Use the same first and last date. Half-day leave needs reviewed half-day attendance before payroll can be finalized.</p>}
        <Button type="submit" variant="primary" disabled={busy} className="min-h-[44px]">{busy ? "Saving…" : "Submit leave request"}</Button>
      </form>
    </section>
    {selected && <section aria-labelledby="leave-review-heading" className="rounded-2xl border border-orange-200 bg-orange-50 p-4 sm:p-6">
      <h2 id="leave-review-heading" ref={reviewHeading} tabIndex={-1} className="text-lg font-semibold text-stone-900 focus:outline-none">{mode === "CANCEL_APPROVAL" ? "Cancel approved leave" : "Review leave request"}</h2>
      <p className="mt-1 text-sm text-stone-700"><span className="block whitespace-pre-wrap">Private reason: {selected.reason||"No reason recorded"}</span>{selected.user.name}: {formatDate(selected.startDate)} – {formatDate(selected.endDate)} · {selected.days} {selected.days === 1 ? "day" : "days"}</p>
      <LeaveRequestPreview startDate={selected.startDate} endDate={selected.endDate} duration={selected.days === 0.5 ? 'HALF_DAY' : 'FULL_DAY'} userId={selected.userId} excludeRequestId={selected.id} />
      <form onSubmit={submitReview} className="mt-4 space-y-4">
        <fieldset disabled={busy} className="space-y-4">
          <legend className="sr-only">Founder review</legend>
          {mode === "REVIEW" && <Select label="Decision" placeholder="Choose a decision" required options={[{value:"APPROVE",label:"Approve"},{value:"REJECT",label:"Reject"}]} value={decision} onChange={event => { setDecision(event.target.value); setConfirmed(false); }} className="min-h-[44px]" />}
          {decision === "APPROVE" && mode === "REVIEW" && <Select label="Approved category" placeholder="Choose the reviewed category" required options={categories} value={finalType} onChange={event => { setFinalType(event.target.value as LeaveCategory); setConfirmed(false); }} className="min-h-[44px]" />}
          <div className="space-y-1.5"><label htmlFor="leave-review-note" className="text-xs font-medium text-stone-700">Review note</label><textarea id="leave-review-note" required minLength={5} maxLength={2000} rows={3} value={reviewNotes} onChange={event => setReviewNotes(event.target.value)} className="w-full rounded-lg border border-stone-300 p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700" /></div>
          {(decision === "APPROVE" || mode === "CANCEL_APPROVAL") && <div className="space-y-3 text-sm text-stone-700"><p>Current payroll treats paid, casual and sick leave as paid. Review the employee’s agreement and dates; this does not grant a new leave allowance. Locked or paid payroll needs a separate adjustment.</p><label className="flex min-h-[44px] items-start gap-3 rounded-lg border border-orange-200 bg-white p-3"><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 h-5 w-5 shrink-0" /><span>I reviewed the dates, category and payroll effect against the employee’s agreement.</span></label></div>}
        </fieldset>
        <div className="flex flex-wrap gap-3"><Button type="submit" variant="primary" disabled={busy} className="min-h-[44px]">Save review</Button><Button type="button" variant="outline" disabled={busy} onClick={closeReview} className="min-h-[44px]">Close review</Button></div>
      </form>
    </section>}
    <section aria-labelledby="leave-list-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 id="leave-list-heading" ref={listHeading} tabIndex={-1} className="text-lg font-semibold text-stone-900 focus:outline-none">{founder ? "Team leave requests" : "Your leave requests"}</h2><p className="text-sm text-stone-600">{data.total} {data.total === 1 ? "request" : "requests"}</p></div><div className="w-full sm:w-52"><Select label="Filter status" value={status} disabled={busy} options={statuses} onChange={event => {setStatus(event.target.value);setPage(1);closeReview();}} className="min-h-[44px]" /></div><Button type="button" variant="outline" disabled={loading || busy} onClick={() => {setError("");setRefresh(value => value + 1);}} className="min-h-[44px]">Refresh requests</Button></div>
      {loading ? <p role="status" className="text-sm text-stone-600">Loading leave requests…</p> : !data.records.length ? <p className="rounded-xl border border-dashed border-stone-300 p-6 text-sm text-stone-600">No requests match this view.</p> : <div className="space-y-3">{data.records.map(request => <article key={request.id} aria-label={`Leave request ${request.startDate}`} className="min-w-0 space-y-3 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-stone-900">{request.user.name}</h3><p className="text-sm text-stone-600">{formatDate(request.startDate)} – {formatDate(request.endDate)}</p></div><Badge variant={request.status === "APPROVED" ? "success" : request.status === "PENDING" ? "warning" : request.status === "REJECTED" ? "destructive" : "default"}>{request.status.charAt(0) + request.status.slice(1).toLowerCase()}</Badge></div>
        <p className="text-sm text-stone-700">{request.days} {request.days === 1 ? "day" : "days"} · {categories.find(category => category.value === request.type)?.label}</p>
        <p className="text-xs text-stone-500">{request.reviewedAt?"Reviewed by "+(request.reviewedBy?.name||"a founder")+" · "+new Date(request.reviewedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"Awaiting founder review"}. Private reasons appear only in the review.</p>
        {request.reviewNotes && <div className="rounded-lg bg-stone-50 p-3"><h4 className="text-xs font-semibold text-stone-600">Review history</h4><p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-700">{request.reviewNotes}</p></div>}
        <div className="flex flex-wrap gap-3">
          {request.userId === user?.id && request.status === "PENDING" && <Button type="button" variant="outline" disabled={busy} onClick={() => void mutate(request, {action:"CANCEL"})} className="min-h-[44px]">Cancel request</Button>}
          {founder && request.userId !== user?.id && request.status === "PENDING" && <Button type="button" variant="primary" disabled={busy} onClick={() => openReview(request,"REVIEW")} className="min-h-[44px]">Review request</Button>}
          {founder && request.userId !== user?.id && request.status === "APPROVED" && <Button type="button" variant="outline" disabled={busy} onClick={() => openReview(request,"CANCEL_APPROVAL")} className="min-h-[44px]">Cancel approval</Button>}
          {founder && request.userId === user?.id && request.status === "PENDING" && <p className="text-xs text-stone-600">Another founder must review your request.</p>}
        </div>
      </article>)}</div>}
      <nav aria-label="Leave request pages" className="flex flex-wrap items-center justify-between gap-3"><Button type="button" variant="outline" disabled={page <= 1 || loading || busy} onClick={() => {setPage(value=>value-1);closeReview();}} className="min-h-[44px]">Previous page</Button><span className="text-sm text-stone-600">Page {data.page} of {data.totalPages}</span><Button type="button" variant="outline" disabled={page >= data.totalPages || loading || busy} onClick={() => {setPage(value=>value+1);closeReview();}} className="min-h-[44px]">Next page</Button></nav>
    </section>
  </div>;
}
