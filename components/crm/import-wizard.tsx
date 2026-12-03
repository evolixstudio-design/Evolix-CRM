"use client";

import * as React from "react";
import {
  Upload,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toast } from '@/components/ui/toast';
import { importCandidateSchema } from '@/lib/validation/crm-import';
import { Badge } from "@/components/ui/badge";
import { ALL_SALES_STAGES, CONTACT_TYPE_OPTIONS, SALES_STAGE_LABELS } from "@/lib/crm/constants";
import { ContactType, SalesStage } from "@prisma/client";

interface ImportWizardProps {
  campaigns: { id: string; code: string; name: string }[];
  owners: { id: string; name: string; email?: string }[];
  onImportComplete: () => void;
}

const MAPPABLE_FIELDS = [
  { key: "externalId", label: "External Lead ID" },
  { key: "name", label: "Client / Business Name" },
  { key: "companyName", label: "Company Name" },
  { key: "email", label: "Email address" },
  { key: "phone", label: "Phone / WhatsApp (or email)" },
  { key: "alternatePhone", label: "Alternate Phone" },
  { key: "campaign", label: "Campaign" },
  { key: "contactType", label: "Contact Type" },
  { key: "salesStage", label: "Sales Stage / Status" },
  { key: "priority", label: "Priority" },
  { key: "requirement", label: "Project Requirement" },
  { key: "meetingStatus", label: "Meeting Status" },
  { key: "prototypeStatus", label: "Prototype Status" },
  { key: "prototypeUrl", label: "Prototype Link" },
  { key: "quotationStatus", label: "Quotation Status" },
  { key: "commercialNotes", label: "Commercial Pricing / Notes" },
  { key: "lastContactDetail", label: "Latest Communication" },
  { key: "lastContactDate", label: "Last Contact Date" },
  { key: "nextFollowUpDate", label: "Next Follow-up Date" },
  { key: "nextAction", label: "Next Action" },
  { key: "blocker", label: "Closure / Blocker" },
] as const;

export function ImportWizard({ campaigns, owners, onImportComplete }: ImportWizardProps) {
  const [selectedCampaignId, setSelectedCampaignId] = React.useState("");
  const [newCampaignName, setNewCampaignName] = React.useState("");
  const [newCampaignCode, setNewCampaignCode] = React.useState("");
  const [ownerId, setOwnerId] = React.useState("");
  const [duplicateStrategy, setDuplicateStrategy] = React.useState<"SKIP" | "LINK_CAMPAIGN">("SKIP");

  const [fileName, setFileName] = React.useState("");
  const [rawUploadPayload, setRawUploadPayload] = React.useState<{
    fileName: string;
    fileBase64?: string;
    textContent?: string;
    jsonContent?: string;
  } | null>(null);

  const [preview, setPreview] = React.useState<any | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [editableRecords, setEditableRecords] = React.useState<any[]>([]);
  const [report, setReport] = React.useState<any | null>(null);
  const [batches, setBatches] = React.useState<any[]>([]);

  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [toast,setToast]=React.useState<{type:'success'|'error'|'info';title:string;message:string}|null>(null);
  const eligibleCount=editableRecords.filter(rec=>importCandidateSchema.safeParse(rec).success&&!rec.isDuplicateInDb&&!rec.isDuplicateInFile).length;

  const fetchBatches = React.useCallback(async () => {
    try {
      const res = await fetch("/api/crm/import/batches");
      const json = await res.json();
      if (json.success) setBatches(json.data || []);
    } catch {}
  }, []);

  React.useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  const runPreview = async (payload: any, customMapping?: Record<string, string>, sheetName?: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    setReport(null);
    try {
      const res = await fetch("/api/crm/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          sheetName,
          customMapping,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || "Failed to parse uploaded file.");
      }
      setPreview(json.data);
      setMapping(json.data.suggestedMapping || {});
      setEditableRecords(json.data.records || []);
    } catch (err: any) {
      setErrorMsg(err.message);
      setToast({type:'error',title:'Import needs attention',message:`${err.message} Your file and column mapping are kept. Correct flagged rows or retry.`});
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const lower = file.name.toLowerCase();
    const reader = new FileReader();

    if (lower.endsWith(".xlsx")) {
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        const payload = { fileName: file.name, fileBase64: base64 };
        setRawUploadPayload(payload);
        runPreview(payload);
      };
      reader.readAsDataURL(file);
    } else if (lower.endsWith(".json")) {
      reader.onload = () => {
        const text = String(reader.result || "");
        const payload = { fileName: file.name, jsonContent: text };
        setRawUploadPayload(payload);
        runPreview(payload);
      };
      reader.readAsText(file);
    } else {
      reader.onload = () => {
        const text = String(reader.result || "");
        const payload = { fileName: file.name, textContent: text };
        setRawUploadPayload(payload);
        runPreview(payload);
      };
      reader.readAsText(file);
    }
  };

  const handleRecordEdit = (rowNumber: number, field: string, value: any) => {
    setEditableRecords((prev) =>
      prev.map((rec) => (rec.rowNumber === rowNumber ? { ...rec, [field]: value } : rec))
    );
  };

  const handleExecuteImport = async (dryRun: boolean) => {
    if (!preview || editableRecords.length === 0) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/crm/import/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: fileName || preview.fileName,
          campaignId: selectedCampaignId && selectedCampaignId !== "__NEW__" ? selectedCampaignId : undefined,
          campaignName: selectedCampaignId === "__NEW__" ? newCampaignName : undefined,
          campaignCode: selectedCampaignId === "__NEW__" ? newCampaignCode : undefined,
          ownerId,
          duplicateStrategy,
          detectedCampaigns: preview.detectedCampaigns,
          records: editableRecords,
          dryRun,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || "Import execution failed.");
      }
      setReport(json.data);
      setToast({type:json.data.failedCount?'info':json.data.dryRun?'info':'success',title:json.data.dryRun?'Preview checked; nothing saved':json.data.replayed?'Previously confirmed import':'Import confirmed',message:`${json.data.savedCount} saved · ${json.data.skippedCount} skipped · ${json.data.failedCount} failed. Review the row details below.`});
      if (!dryRun) {
        await fetchBatches();
        onImportComplete();
      }
    } catch (err: any) {
      setErrorMsg(err.message);
      setToast({type:'error',title:'Import needs attention',message:`${err.message} Your file and column mapping are kept. Correct flagged rows or retry.`});
    } finally {
      setIsLoading(false);
    }
  };

  const handleRollbackBatch = async (batchId: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/crm/import/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Rollback failed");
      await fetchBatches();
      onImportComplete();
    } catch (err: any) {
      setErrorMsg(err.message);
      setToast({type:'error',title:'Import needs attention',message:`${err.message} Your file and column mapping are kept. Correct flagged rows or retry.`});
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {toast&&<div role="status" className="fixed right-4 bottom-4 z-[90] max-w-[calc(100vw-2rem)]"><Toast {...toast} onClose={()=>setToast(null)}/></div>}
      {/* Step 1: Campaign, Upload & Owner */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#c2410c]" />
              Import leads
            </h3>
            <p className="text-stone-500 mt-0.5">
              Upload a file, map your columns and review flagged rows. Each lead needs a valid email or phone. Maximum 1,000 rows per import.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold mb-1">1. Target Campaign (or auto-detect)</label>
            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900"
            >
              <option value="">Auto-detect / Create from File</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.code}] {c.name}
                </option>
              ))}
              <option value="__NEW__">+ Create New Campaign Now</option>
            </select>

            {selectedCampaignId === "__NEW__" && (
              <div className="grid grid-cols-3 gap-2 mt-2">
                <input
                  placeholder="Code"
                  value={newCampaignCode}
                  onChange={(e) => setNewCampaignCode(e.target.value.toUpperCase())}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono uppercase"
                />
                <input
                  placeholder="New Campaign Name"
                  value={newCampaignName}
                  onChange={(e) => setNewCampaignName(e.target.value)}
                  className="col-span-2 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold mb-1">2. Assign Imported Owner</label>
            <select
              aria-label="Imported lead owner"
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900"
            >
              <option value="">Choose lead owner</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1">3. Duplicate Phone Strategy</label>
            <select
              value={duplicateStrategy}
              onChange={(e) => setDuplicateStrategy(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900"
            >
              <option value="SKIP">Skip Existing Contacts (Preserve Cleanliness)</option>
              <option value="LINK_CAMPAIGN">Link Existing Contact to Campaign (No Duplicate Lead)</option>
            </select>
          </div>
        </div>

        {/* File Drop Input */}
        <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-[#e7e0d3] dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900/40 cursor-pointer hover:border-[#c2410c] transition-colors">
          <Upload className="w-6 h-6 text-[#c2410c] mb-2" />
          <span className="font-bold text-stone-800 dark:text-stone-200">
            {fileName ? `Selected: ${fileName}` : "Click to upload Excel (.xlsx), CSV (.csv), or JSON (.json)"}
          </span>
          <span className="text-[11px] text-stone-500 mt-0.5">
            Email or phone is required. Duplicate contacts are preserved; separate businesses are not merged.
          </span>
          <input type="file" accept=".xlsx,.csv,.tsv,.json" onChange={handleFileChange} className="hidden" />
        </label>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Preview & Column Mapping */}
      {preview && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#ede8df] dark:border-stone-800">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">Format: {preview.format.toUpperCase()}</Badge>
              <Badge variant="outline">Total Rows: {preview.totalRows}</Badge>
              <Badge variant="success">Valid: {preview.validCount}</Badge>
              <Badge variant="warning">Duplicates: {preview.duplicateCount}</Badge>
              {preview.invalidPhoneCount > 0 && (
                <Badge variant="destructive">Flagged rows: {preview.invalidPhoneCount}</Badge>
              )}
              {preview.complianceIsolateCount > 0 && (
                <Badge variant="outline" className="border-amber-400 text-amber-700">
                  Compliance Isolate: {preview.complianceIsolateCount}
                </Badge>
              )}
            </div>

            {preview.sheetNames?.length > 1 && rawUploadPayload && (
              <div className="flex items-center gap-2">
                <span className="text-stone-500">Sheet:</span>
                <select
                  value={preview.selectedSheet}
                  onChange={(e) => runPreview(rawUploadPayload, undefined, e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                >
                  {preview.sheetNames.map((sn: string) => (
                    <option key={sn} value={sn}>
                      {sn}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Column Mapping Section */}
          {preview.detectedHeaders?.length > 0 && (
            <details className="p-3 rounded-xl bg-[#faf9f5] dark:bg-stone-900/50 border border-[#ede8df] dark:border-stone-800">
              <summary className="font-bold cursor-pointer text-stone-800 dark:text-stone-200">
                Column Mapping (Auto-detected — click to customize)
              </summary>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3">
                {MAPPABLE_FIELDS.map((mf) => (
                  <div key={mf.key}>
                    <label className="text-[10px] text-stone-500 block mb-0.5">{mf.label}</label>
                    <select
                      value={mapping[mf.key] || ""}
                      onChange={(e) => setMapping({ ...mapping, [mf.key]: e.target.value })}
                      className="w-full px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px]"
                    >
                      <option value="">— Ignore —</option>
                      {preview.detectedHeaders.map((h: string) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              {rawUploadPayload && (
                <div className="pt-3 flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => runPreview(rawUploadPayload, mapping, preview.selectedSheet)}
                  >
                    <RefreshCw className="w-3 h-3 mr-1" /> Re-apply Mapping
                  </Button>
                </div>
              )}
            </details>
          )}

          {/* Editable Preview Table */}
          <div className="overflow-x-auto max-h-96 border border-[#ede8df] dark:border-stone-800 rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#faf9f5] dark:bg-stone-900 text-[11px] font-semibold text-stone-500 border-b border-[#ede8df] dark:border-stone-800">
                <tr>
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Name (Editable)</th>
                  <th className="py-2 px-3">Phone (Editable)</th><th className="py-2 px-3">Email (Editable)</th>
                  <th className="py-2 px-3">Campaign</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Stage</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                {editableRecords.map((rec) => (
                  <tr key={rec.rowNumber}>
                    <td className="py-2 px-3 font-mono text-[10px] text-stone-400">
                      {rec.externalId || rec.rowNumber}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        aria-label={`Name for row ${rec.rowNumber}`} value={rec.name}
                        onChange={(e) => handleRecordEdit(rec.rowNumber, "name", e.target.value)}
                        className="w-full px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-transparent"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        aria-label={`Phone for row ${rec.rowNumber}`} value={rec.phoneRaw}
                        onChange={(e) => {
                          handleRecordEdit(rec.rowNumber, "phoneRaw", e.target.value);
                          handleRecordEdit(rec.rowNumber, "phoneNormalized", e.target.value);
                        }}
                        className="w-36 px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-transparent font-mono"
                      />
                    </td>
                    <td className="py-2 px-3"><input aria-label={`Email for row ${rec.rowNumber}`} value={rec.email||''} onChange={e=>handleRecordEdit(rec.rowNumber,'email',e.target.value)} className="min-w-48 w-full rounded border border-stone-200 px-2 py-1"/></td>
                    <td className="py-2 px-3 text-[11px]">{rec.campaignName || rec.campaignCode}</td>
                    <td className="py-2 px-3">
                      <select
                        value={rec.contactType}
                        onChange={(e) => handleRecordEdit(rec.rowNumber, "contactType", e.target.value as ContactType)}
                        className="px-1.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-transparent text-[11px]"
                      >
                        {CONTACT_TYPE_OPTIONS.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={rec.salesStage}
                        onChange={(e) => handleRecordEdit(rec.rowNumber, "salesStage", e.target.value as SalesStage)}
                        className="px-1.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-transparent text-[11px]"
                      >
                        {ALL_SALES_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {SALES_STAGE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      {!importCandidateSchema.safeParse(rec).success ? (
                        <Badge variant="destructive" className="text-[10px]">
                          Needs correction
                        </Badge>
                      ) : rec.isDuplicateInDb||rec.isDuplicateInFile ? (
                        <Badge variant="warning" className="text-[10px]">
                          Duplicate: {rec.duplicateExistingName||'earlier file row'}
                        </Badge>
                      ) : rec.salesStage === SalesStage.COMPLIANCE_HOLD ? (
                        <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-700">
                          <ShieldAlert className="w-3 h-3 mr-1" /> Compliance Isolate
                        </Badge>
                      ) : (
                        <Badge variant="success" className="text-[10px]">
                          Ready
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p role="status">{eligibleCount} eligible new leads. Flagged rows will be reported as failed; duplicates will be skipped. Choose a lead owner before saving.</p><ul className="space-y-1 text-rose-700">{editableRecords.flatMap(rec=>{const result=importCandidateSchema.safeParse(rec);return result.success?[]:[<li key={rec.rowNumber}>Row {rec.rowNumber}: {result.error.issues.map(issue=>`${issue.path.join('.')}: ${issue.message}`).join('; ')}</li>]})}</ul><div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <Button size="sm" variant="outline" disabled={isLoading} onClick={() => handleExecuteImport(true)}>
              Check without saving
            </Button>
            <Button size="sm" variant="primary" disabled={isLoading||!ownerId} onClick={() => handleExecuteImport(false)}>
              {isLoading ? "Processing..." : `Import ${eligibleCount} eligible leads`}
            </Button>
          </div>
        </div>
      )}

      {/* Import Report Output */}
      {report && (
        <div className="p-5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-2">
          <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {report.dryRun ? "Dry-Run Verification Report (0 DB rows mutated)" : `Import Executed: ${report.batchCode}`}
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-2">
            <div>
              <span className="text-[10px] text-stone-500 block">Processed</span>
              <span className="font-bold">{report.totalRecordsProcessed}</span>
            </div>
            <div>
              <span className="text-[10px] text-stone-500 block">Saved leads</span>
              <span className="font-bold text-emerald-700">{report.importedLeadsCount}</span>
            </div>
            <div>
              <span className="text-[10px] text-stone-500 block">Linked Multi-Camp</span>
              <span className="font-bold">{report.linkedExistingCount}</span>
            </div>
            <div>
              <span className="text-[10px] text-stone-500 block">Skipped duplicates</span>
              <span className="font-bold">{report.skippedDuplicatesCount}</span>
            </div>
            <div>
              <span className="text-[10px] text-stone-500 block">Follow-Ups (Open / Cond)</span>
              <span className="font-bold">
                {report.importedTasksCount} ({report.openTasksCount} / {report.conditionalTasksCount})
              </span>
            </div>
            <div>
              <span className="text-[10px] text-stone-500 block">Opportunities</span>
              <span className="font-bold">{report.importedOpportunitiesCount}</span>
            </div>
          </div>
        </div>
      )}

      {report?.rows?.length>0&&<details open={report.failedCount>0} className="rounded-xl border border-stone-200 bg-white p-4"><summary className="cursor-pointer font-semibold">Import row results · {report.failedCount} failed</summary><ul className="mt-3 space-y-2">{report.rows.map((row:any)=><li key={row.rowNumber} className={row.status==='FAILED'?'text-rose-700':'text-stone-600'}>Row {row.rowNumber} · {row.status.replaceAll('_',' ')} · {row.message}</li>)}</ul></details>}
      {/* Import Batch Audit & Rollback History */}
      {batches.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 overflow-hidden">
          <div className="px-5 py-3 border-b border-[#ede8df] dark:border-stone-800 font-bold">
            Recent Import Batches &amp; Rollback Safety
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#ede8df] dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900/40 text-stone-500">
                  <th className="py-2 px-4">Batch Code</th>
                  <th className="py-2 px-3">File</th>
                  <th className="py-2 px-3">Imported</th>
                  <th className="py-2 px-3">Dups</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 px-4 font-mono font-semibold">{b.batchCode}</td>
                    <td className="py-2 px-3">{b.fileName}</td>
                    <td className="py-2 px-3 font-bold">{b.importedCount}</td>
                    <td className="py-2 px-3">{b.duplicateCount}</td>
                    <td className="py-2 px-3">
                      <Badge variant="outline" className="text-[10px]">
                        {b.status}
                      </Badge>
                    </td>
                    <td className="py-2 px-4 text-right">
                      {b.status === "COMPLETED" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isLoading}
                          onClick={() => handleRollbackBatch(b.id)}
                          className="h-7 text-[11px] text-rose-600"
                        >
                          <RotateCcw className="w-3 h-3 mr-1" /> Rollback
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
