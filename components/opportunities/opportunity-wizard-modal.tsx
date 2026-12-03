"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  OpportunityClassification,
  ProjectServiceType,
  SupportTicketCoverage,
} from "@prisma/client";
import {
  Sparkles,
  Layers,
  FilePlus,
  RefreshCw,
  HelpCircle,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Clock,
  IndianRupee,
} from "lucide-react";

export interface OpportunityWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  clientId: string;
  clientName: string;
  existingRequestId?:string;
  clientProjects?: Array<{ id: string; name: string; contractValue?: number | null }>;
  onSuccess?: () => void;
}

export function OpportunityWizardModal({
  isOpen,
  onClose,
  clientId,
  clientName,
  existingRequestId,
  clientProjects = [],
  onSuccess,
}: OpportunityWizardModalProps) {
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const createdId = React.useRef<string | null>(null);

  // Step 1 State: Request Details
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [serviceType, setServiceType] = React.useState<ProjectServiceType>(ProjectServiceType.OTHER);
  const [relatedProjectId, setRelatedProjectId] = React.useState<string>("");
  const [estimatedValue, setEstimatedValue] = React.useState<string>("");
  const [estimatedDays, setEstimatedDays] = React.useState<string>("");

  // Step 2 State: Classification
  const [classification, setClassification] = React.useState<OpportunityClassification>(
    OpportunityClassification.CHANGE_REQUEST
  );
  const [supportCoverage, setSupportCoverage] = React.useState<SupportTicketCoverage>(
    SupportTicketCoverage.WARRANTY
  );
  const [monthlyAmount, setMonthlyAmount] = React.useState<string>("");
  const [billingFrequency, setBillingFrequency] = React.useState("MONTHLY");
  const [durationMonths,setDurationMonths]=React.useState(12);

  // Reset on open
  React.useEffect(() => {
    if (isOpen) {
      setStep(1);
      createdId.current=existingRequestId||null;
      setTitle("");
      setDescription("");
      setServiceType(ProjectServiceType.OTHER);
      setRelatedProjectId("");
      setEstimatedValue("");
      setEstimatedDays("");
      setClassification(OpportunityClassification.CHANGE_REQUEST);
      setSupportCoverage(SupportTicketCoverage.WARRANTY);
      setError(null);
    }
  }, [isOpen, clientId,existingRequestId]);
  React.useEffect(()=>{if(!isOpen||!existingRequestId)return;const controller=new AbortController();fetch('/api/opportunities/'+existingRequestId,{signal:controller.signal,cache:'no-store'}).then(async response=>{const result=await response.json();if(!response.ok||result.data?.clientId!==clientId)throw Error('This saved request is not available for this business.');const request=result.data;setTitle(request.title);setDescription(request.description||'');setServiceType(request.serviceType);setRelatedProjectId(request.relatedProjectId||'');setEstimatedValue(request.estimatedValue?String(request.estimatedValue):'');setEstimatedDays(request.estimatedDays?String(request.estimatedDays):'');setStep(2)}).catch(error=>{if(!controller.signal.aborted)setError(error.message)});return()=>controller.abort()},[isOpen,existingRequestId,clientId]);

  const handleNextToStep2 = () => {
    if (!title.trim()) {
      setError("Please provide a request title.");
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleNextToStep3 = () => {
    if (
      (classification === OpportunityClassification.INCLUDED_SCOPE ||
        classification === OpportunityClassification.CHANGE_REQUEST) &&
      !relatedProjectId
    ) {
      setError("Please select an existing project for Included Scope or Change Request.");
      return;
    }
    setError(null);
    setStep(3);
  };

  const handleCommit = async () => {
    try {
      setLoading(true);
      setError(null);

      // Preserve the saved request when classification fails, so Retry never creates another request.
      if (!createdId.current) {
      const createRes = await fetch(`/api/clients/${clientId}/opportunities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          serviceType,
          relatedProjectId: relatedProjectId || undefined,
          estimatedValue: estimatedValue ? parseFloat(estimatedValue) : undefined,
          estimatedDays: estimatedDays ? parseInt(estimatedDays, 10) : undefined,
        }),
      });

      const createData = await createRes.json();
      if (!createData.success) {
        throw new Error(createData.error || "Failed to create opportunity");
      }

      createdId.current = createData.data.id;
      }
      const oppId = createdId.current;

      // 2. Classify Opportunity
      const classifyRes = await fetch(`/api/opportunities/${oppId}/classify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classification,
          additionalAmount: estimatedValue ? parseFloat(estimatedValue) : undefined,
          additionalDays: estimatedDays ? parseInt(estimatedDays, 10) : undefined,
          coverage: supportCoverage,
          monthlyAmount: monthlyAmount ? parseFloat(monthlyAmount) : estimatedValue ? parseFloat(estimatedValue) : undefined,
          billingFrequency,durationMonths,
        }),
      });

      const classifyData = await classifyRes.json();
      if (!classifyData.success) {
        throw new Error(classifyData.error || "Failed to classify opportunity");
      }

      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`New Opportunity — ${clientName}`}
      description="Record the request, choose its commercial path and review the linked work before saving. No email or invoice is sent."
      className="max-w-3xl"
    >
      <div className="space-y-6">
        {/* Step Indicator */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 text-xs font-semibold">
          <div className={`flex items-center space-x-2 ${step >= 1 ? "text-amber-600 dark:text-amber-400" : "text-slate-400"}`}>
            <span className="h-6 w-6 rounded-full bg-amber-100 dark:bg-amber-950 flex items-center justify-center font-bold">1</span>
            <span>Request Details</span>
          </div>
          <div className="w-8 h-0.5 bg-slate-200 dark:bg-slate-800" />
          <div className={`flex items-center space-x-2 ${step >= 2 ? "text-amber-600 dark:text-amber-400" : "text-slate-400"}`}>
            <span className="h-6 w-6 rounded-full bg-amber-100 dark:bg-amber-950 flex items-center justify-center font-bold">2</span>
            <span>Classification</span>
          </div>
          <div className="w-8 h-0.5 bg-slate-200 dark:bg-slate-800" />
          <div className={`flex items-center space-x-2 ${step === 3 ? "text-amber-600 dark:text-amber-400" : "text-slate-400"}`}>
            <span className="h-6 w-6 rounded-full bg-amber-100 dark:bg-amber-950 flex items-center justify-center font-bold">3</span>
            <span>Impact Preview</span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-center space-x-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* STEP 1: REQUEST DETAILS */}
        {step === 1 && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Opportunity / Request Title *
              </label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Add 100-product catalogue, SEO Retainer, Logo Redesign"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Service Category
                </label>
                <Select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value as ProjectServiceType)}
                  options={[
                    { label: "Website Development", value: ProjectServiceType.WEBSITE },
                    { label: "Custom Software", value: ProjectServiceType.SOFTWARE },
                    { label: "Social Media Management", value: ProjectServiceType.SOCIAL_MEDIA },
                    { label: "Digital Marketing & Ads", value: ProjectServiceType.DIGITAL_MARKETING },
                    { label: "Branding & Identity", value: ProjectServiceType.BRANDING },
                    { label: "SEO & Content", value: ProjectServiceType.SEO },
                    { label: "AI Automation", value: ProjectServiceType.AI_AUTOMATION },
                    { label: "Other Service", value: ProjectServiceType.OTHER },
                  ]}
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Existing project (required for included work or a paid change; otherwise reference only)
                </label>
                <Select
                  value={relatedProjectId}
                  onChange={(e) => setRelatedProjectId(e.target.value)}
                  options={[
                    { label: "— No Related Project (Standalone) —", value: "" },
                    ...clientProjects.map((p) => ({ label: p.name, value: p.id })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Estimated Commercial Value (INR ₹)
                </label>
                <Input
                  type="number"
                  value={estimatedValue}
                  onChange={(e) => setEstimatedValue(e.target.value)}
                  placeholder="e.g., 25000"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Estimated Working Days
                </label>
                <Input
                  type="number"
                  value={estimatedDays}
                  onChange={(e) => setEstimatedDays(e.target.value)}
                  placeholder="e.g., 7"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Detailed Scope Description & Notes
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specific client requirements, deliverables list, or reference notes..."
                className="w-full h-24 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100 dark:border-slate-800">
              <Button variant="primary" size="sm" onClick={handleNextToStep2} className="bg-amber-600 hover:bg-amber-700 text-white font-bold">
                Next: Classify Request
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: GUIDED CLASSIFICATION */}
        {step === 2 && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-400 font-medium">
              Classify how this opportunity will be routed according to operational business rules:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option 1: Included Scope */}
              <div
                onClick={() => setClassification(OpportunityClassification.INCLUDED_SCOPE)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  classification === OpportunityClassification.INCLUDED_SCOPE
                    ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-2 font-bold text-slate-900 dark:text-white mb-1">
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  <span>1. Included Scope</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Work is already covered in the contract or remaining revision allowance. Creates a task in current project; zero extra charge or quotation.
                </p>
              </div>

              {/* Option 2: Change Request */}
              <div
                onClick={() => setClassification(OpportunityClassification.CHANGE_REQUEST)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  classification === OpportunityClassification.CHANGE_REQUEST
                    ? "border-amber-500 bg-amber-50/50 dark:bg-amber-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-2 font-bold text-slate-900 dark:text-white mb-1">
                  <Layers className="h-4 w-4 text-amber-600" />
                  <span>2. Change Request</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Expands scope of a running project. Creates supplementary quotation (<code className="text-amber-700 font-mono">CRQ-...</code>), updates revised project value upon client approval.
                </p>
              </div>

              {/* Option 3: New Project */}
              <div
                onClick={() => setClassification(OpportunityClassification.NEW_PROJECT)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  classification === OpportunityClassification.NEW_PROJECT
                    ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-2 font-bold text-slate-900 dark:text-white mb-1">
                  <FilePlus className="h-4 w-4 text-indigo-600" />
                  <span>3. New Project</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  A distinct service, deliverable, or milestone contract. Reuses this client, creates a new quotation, and on approval sets up a separate project.
                </p>
              </div>

              {/* Option 4: Recurring Service */}
              <div
                onClick={() => setClassification(OpportunityClassification.RECURRING_SERVICE)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  classification === OpportunityClassification.RECURRING_SERVICE
                    ? "border-purple-500 bg-purple-50/50 dark:bg-purple-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-2 font-bold text-slate-900 dark:text-white mb-1">
                  <RefreshCw className="h-4 w-4 text-purple-600" />
                  <span>4. Recurring Retainer</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Monthly/quarterly repeated retainers (e.g. SMM, maintenance). Creates a recurring contract and billing periods after quotation acceptance.
                </p>
              </div>

              {/* Option 5: Support Request */}
              <div
                onClick={() => setClassification(OpportunityClassification.SUPPORT_REQUEST)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all sm:col-span-2 ${
                  classification === OpportunityClassification.SUPPORT_REQUEST
                    ? "border-sky-500 bg-sky-50/50 dark:bg-sky-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-2 font-bold text-slate-900 dark:text-white mb-1">
                  <HelpCircle className="h-4 w-4 text-sky-600" />
                  <span>5. Support Request</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Post-delivery fixes, adjustments, or maintenance tickets. Classify as Warranty (free), Goodwill, or Chargeable (requires quote/approval before work).
                </p>

                {classification === OpportunityClassification.SUPPORT_REQUEST && (
                  <div className="mt-3 pt-3 border-t border-sky-200 dark:border-sky-900 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setSupportCoverage(SupportTicketCoverage.WARRANTY); }}
                      className={`p-2 text-center rounded-lg border font-bold ${
                        supportCoverage === SupportTicketCoverage.WARRANTY ? "bg-sky-600 text-white border-sky-600" : "bg-white dark:bg-slate-900 text-slate-700"
                      }`}
                    >
                      Warranty (Free)
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setSupportCoverage(SupportTicketCoverage.FREE_GOODWILL); }}
                      className={`p-2 text-center rounded-lg border font-bold ${
                        supportCoverage === SupportTicketCoverage.FREE_GOODWILL ? "bg-sky-600 text-white border-sky-600" : "bg-white dark:bg-slate-900 text-slate-700"
                      }`}
                    >
                      Goodwill (Free)
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setSupportCoverage(SupportTicketCoverage.CHARGEABLE); }}
                      className={`p-2 text-center rounded-lg border font-bold ${
                        supportCoverage === SupportTicketCoverage.CHARGEABLE ? "bg-sky-600 text-white border-sky-600" : "bg-white dark:bg-slate-900 text-slate-700"
                      }`}
                    >
                      Chargeable (Paid)
                    </button>
                  </div>
                )}
              </div>
            </div>

            {classification===OpportunityClassification.RECURRING_SERVICE&&<div className="space-y-3 rounded border p-3">
              <label className="block text-sm">Monthly retainer (INR)<input required type="number" min="0.01" step="0.01" className="block w-full rounded border p-2" value={monthlyAmount} onChange={e=>setMonthlyAmount(e.target.value)}/></label>
              <label className="block text-sm">Billing frequency<select aria-label="Billing frequency" className="block w-full rounded border p-2" value={billingFrequency} onChange={e=>setBillingFrequency(e.target.value)}><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="ANNUALLY">Yearly</option></select></label>
              <label className="block text-sm">Contract duration (months)<input type="number" min={1} max={120} className="block w-full rounded border p-2" value={durationMonths} onChange={e=>setDurationMonths(Number(e.target.value))}/></label>
            </div>}

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" size="sm" disabled={Boolean(createdId.current)} onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
              <Button variant="primary" size="sm" onClick={handleNextToStep3} className="bg-amber-600 hover:bg-amber-700 text-white font-bold">
                Next: Review Impact
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: IMPACT PREVIEW BEFORE COMMIT */}
        {step === 3 && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center space-x-2 text-sm">
                <CheckCircle2 className="h-5 w-5 text-amber-600" />
                <span>Operational Impact Summary</span>
              </h4>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Request Title</span>
                  <p className="font-bold text-slate-900 dark:text-white">{title}</p>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Classification</span>
                  <p className="font-bold text-amber-700 dark:text-amber-400">{classification.replace(/_/g, " ")}</p>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Commercial Fee</span>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {estimatedValue ? `₹${parseFloat(estimatedValue).toLocaleString("en-IN")}` : "No Extra Fee"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Estimated Days</span>
                  <p className="font-bold text-slate-900 dark:text-white">{estimatedDays ? `${estimatedDays} Working Days` : "Not estimated"}</p>
                </div>
              </div>

              {/* Specific Action Breakdown */}
              <div className="p-3 bg-white dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                <span className="font-bold text-slate-800 dark:text-slate-200 block mb-1">Automated System Actions:</span>
                {classification === OpportunityClassification.INCLUDED_SCOPE && (
                  <>
                    <p>• Creates task in current project with <code className="text-emerald-700 font-bold">[Included Scope]</code> tag.</p>
                    <p>• Deducts 1 revision allowance from project balance.</p>
                    <p>• Zero additional invoice or quotation created.</p>
                  </>
                )}
                {classification === OpportunityClassification.CHANGE_REQUEST && (
                  <>
                    <p>• Generates Change Request <code className="text-amber-700 font-bold font-mono">CRQ-2026-XXXX</code>.</p>
                    <p>• Drafts supplementary quotation <code className="text-amber-700 font-bold font-mono">QUO-2026-XXXX</code>.</p>
                    <p>• On client approval: extends target date by {estimatedDays || 0} days, creates new phase & task, drafts invoice.</p>
                  </>
                )}
                {classification === OpportunityClassification.NEW_PROJECT && (
                  <>
                    <p>• Reuses client {clientName}.</p>
                    <p>• Drafts new project quotation <code className="text-indigo-700 font-bold font-mono">QUO-2026-XXXX</code>.</p>
                    <p>• On acceptance: creates separate project, onboarding flow, and advance invoice.</p>
                  </>
                )}
                {classification === OpportunityClassification.RECURRING_SERVICE && (
                  <>
                    <p>• Drafts retainer quotation <code className="text-purple-700 font-bold font-mono">QUO-2026-XXXX</code>.</p>
                    <p>• Creates a {durationMonths}-month contract after acceptance, with {billingFrequency.toLowerCase()} billing periods. A billing period is not a payment.</p>
                  </>
                )}
                {classification === OpportunityClassification.SUPPORT_REQUEST && (
                  <>
                    <p>• Creates Support Ticket <code className="text-sky-700 font-bold font-mono">SUP-2026-XXXX</code> ({supportCoverage}).</p>
                    {supportCoverage === SupportTicketCoverage.CHARGEABLE ? (
                      <p>• Sets status to <code className="font-bold">APPROVAL_REQUIRED</code> before work can begin.</p>
                    ) : (
                      <p>• Sets status to <code className="font-bold">OPEN</code> for immediate resolution.</p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" size="sm" disabled={loading||Boolean(createdId.current)} onClick={() => setStep(2)}>
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleCommit}
                disabled={loading}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                {loading ? "Saving..." : createdId.current ? "Retry routing saved request" : "Save request and create linked work"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
