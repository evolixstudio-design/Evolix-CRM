"use client";

import * as React from "react";
import { Archive, RotateCcw, Search, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Toast } from "@/components/ui/toast";

export function ArchiveConsole() {
  const [entries, setEntries] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "ARCHIVED" | "RESTORED">("ARCHIVED");
  const [entityTypeFilter, setEntityTypeFilter] = React.useState("");
  const [restoreTarget, setRestoreTarget] = React.useState<any>(null);
  const [restoreReason, setRestoreReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  const loadArchive = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (entityTypeFilter) params.set("entityType", entityTypeFilter);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/archive?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed loading archive");
      }
      setEntries(json.data.entries || []);
    } catch (err: any) {
      setToast({ type: "error", title: "Error", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, entityTypeFilter, search]);

  React.useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  const handleRestoreConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/archive/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType: restoreTarget.entityType,
          entityId: restoreTarget.entityId,
          reason: restoreReason,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to restore record");
      }
      setToast({
        type: "success",
        title: "Record Restored",
        message: `${restoreTarget.title} restored to active modules. No related campaign was launched.`,
      });
      setRestoreTarget(null);
      setRestoreReason("");
      await loadArchive();
    } catch (err: any) {
      setToast({ type: "error", title: "Restore Failed", message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#ede8df] dark:border-stone-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#2f2a24] dark:text-stone-100 flex items-center gap-2">
            <Archive className="w-5 h-5" />
            Centralized Archive & Audit Vault
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Zero-deletion policy enforcement: archived business records, reversed financial documents, and restoration logs.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          Permanent deletion disabled across all modules
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-stone-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search archived title or reason..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
        >
          <option value="ARCHIVED">Currently Archived</option>
          <option value="RESTORED">Restored History</option>
          <option value="ALL">All Audit Entries</option>
        </select>
        <select
          value={entityTypeFilter}
          onChange={(e) => setEntityTypeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
        >
          <option value="">All Record Types</option>
          {["LEAD", "CLIENT", "OPPORTUNITY", "QUOTATION", "INVOICE", "PAYMENT", "EXPENSE", "PROJECT", "TASK", "DOMAIN", "SITE", "CREDENTIAL", "IMPORT_BATCH"].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Entries Table */}
      <div className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-[#faf8f4] dark:bg-stone-800/50 border-b border-[#ede8df] dark:border-stone-800">
            <tr className="text-left text-stone-500">
              <th className="py-2.5 px-3 font-medium">Type</th>
              <th className="py-2.5 px-3 font-medium">Record</th>
              <th className="py-2.5 px-3 font-medium">Archive Reason</th>
              <th className="py-2.5 px-3 font-medium">Archived By</th>
              <th className="py-2.5 px-3 font-medium">Status</th>
              <th className="py-2.5 px-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2eee7] dark:divide-stone-800">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-stone-400">
                  Loading archived items...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-stone-400">
                  No matching archive records found.
                </td>
              </tr>
            ) : (
              entries.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 px-3">
                    <Badge variant="default">{row.entityType}</Badge>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-stone-900 dark:text-stone-100">{row.title}</div>
                    <div className="text-[11px] text-stone-400">{row.subtitle || row.entityId}</div>
                  </td>
                  <td className="py-2.5 px-3 max-w-xs">
                    <div className="text-stone-700 dark:text-stone-300">{row.reason}</div>
                    {row.restoreReason && (
                      <div className="text-[11px] text-emerald-700 mt-0.5">
                        Restored: {row.restoreReason}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{row.archivedBy?.name || "System"}</div>
                    <div className="text-[11px] text-stone-400">
                      {new Date(row.archivedAt).toLocaleDateString("en-IN")}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    {row.status === "ARCHIVED" ? (
                      <Badge variant="warning">Archived</Badge>
                    ) : (
                      <Badge variant="success">Restored</Badge>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {row.status === "ARCHIVED" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setRestoreTarget(row);
                          setRestoreReason("");
                        }}
                      >
                        <RotateCcw className="w-3 h-3 mr-1" />
                        Restore
                      </Button>
                    ) : (
                      <span className="text-[11px] text-stone-400">Restored</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleRestoreConfirm}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold">Restore Record: {restoreTarget.title}</h3><p className="mt-2 text-sm">Exact record: {restoreTarget.entityType} / {restoreTarget.entityId}. Restoring makes this record visible again; it does not automatically restore related archived records, send messages or launch a campaign. Conflicts must be resolved before retrying.</p>
            <p className="text-stone-500">
              Restoring re-activates this {restoreTarget.entityType.toLowerCase()} record in active operational views with an audit log entry.
            </p>
            <textarea
              required
              minLength={4}
              rows={3}
              placeholder="Mandatory restore reason (e.g., Re-opened on client request)..."
              value={restoreReason}
              onChange={(e) => setRestoreReason(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRestoreTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting || restoreReason.trim().length < 4}>
                {submitting ? "Restoring..." : "Confirm Restore"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
