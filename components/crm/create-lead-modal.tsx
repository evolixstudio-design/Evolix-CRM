"use client";

import * as React from "react";
import {useDialogFocus} from '@/components/ui/use-dialog-focus';
import { X, Phone, User, Building2, Target, ChevronDown, ChevronUp, AlertCircle, Link2, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COUNTRIES } from "@/components/ui/phone-input";
import { normalizePhone } from "@/lib/utils/phone";
import {
  ALL_SALES_STAGES,
  COMMERCIAL_MODEL_LABELS,
  CONTACT_TYPE_OPTIONS,
  PRIORITY_OPTIONS,
  SALES_STAGE_LABELS,
} from "@/lib/crm/constants";
import { CommercialModel, ContactType, LeadPriority, SalesStage } from "@prisma/client";

interface CreateLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (created: any) => void;
  campaigns: { id: string; name: string; code: string }[];
  owners: { id: string; name: string; email?: string }[];
}

export function CreateLeadModal({
  isOpen,
  onClose,
  onSuccess,
  campaigns,
  owners,
}: CreateLeadModalProps) {
  const dialog=useDialogFocus(isOpen,onClose);
  const [dialCode, setDialCode] = React.useState("+91");
  const [phoneInput, setPhoneInput] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [campaignId, setCampaignId] = React.useState("");
  const [name, setName] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [contactType, setContactType] = React.useState<ContactType>(ContactType.SALES_PROSPECT);
  const [assignedToId, setAssignedToId] = React.useState("");
  const [salesStage, setSalesStage] = React.useState<SalesStage>(SalesStage.NEW);
  const [priority, setPriority] = React.useState<LeadPriority>(LeadPriority.MEDIUM);
  const [requirement, setRequirement] = React.useState("");

  // Progressive details
  const [showProgressive, setShowProgressive] = React.useState(false);
  const [meetingStatus, setMeetingStatus] = React.useState("");
  const [prototypeStatus, setPrototypeStatus] = React.useState("");
  const [prototypeUrl, setPrototypeUrl] = React.useState("");
  const [prototypeFile, setPrototypeFile] = React.useState<{
    fileName: string;
    fileUrl: string;
    fileType: string;
  } | null>(null);
  const [quotationStatus, setQuotationStatus] = React.useState("");
  const [commercialModel, setCommercialModel] = React.useState<CommercialModel>(CommercialModel.ONE_TIME);
  const [estimatedValue, setEstimatedValue] = React.useState("");
  const [quotedValueInr, setQuotedValueInr] = React.useState("");
  const [negotiatedValueInr, setNegotiatedValueInr] = React.useState("");
  const [agreedValueInr, setAgreedValueInr] = React.useState("");
  const [receivedAmountInr, setReceivedAmountInr] = React.useState("");
  const [annualAlternativeInr, setAnnualAlternativeInr] = React.useState("");
  const [commercialNotes, setCommercialNotes] = React.useState("");
  const [lastContactDetail, setLastContactDetail] = React.useState("");
  const [lastContactDate, setLastContactDate] = React.useState("");
  const [nextFollowUpDate, setNextFollowUpDate] = React.useState("");
  const [nextAction, setNextAction] = React.useState("");

  // CRM V3 Multi-Service & Third-Party Catalogues
  const [serviceCatalogue, setServiceCatalogue] = React.useState<any[]>([]);
  const [thirdPartyCatalogue, setThirdPartyCatalogue] = React.useState<any[]>([]);
  const [serviceOpportunities, setServiceOpportunities] = React.useState<
    {
      serviceItemId: string;
      businessLabel: string;
      estimatedValue: string;
      thirdPartyItemIds: string[];
    }[]
  >([]);

  const [phoneValidation, setPhoneValidation] = React.useState<{ isValid: boolean; e164: string | null; display: string | null; error?: string }>({
    isValid: false,
    e164: null,
    display: null,
  });
  const [duplicateLead, setDuplicateLead] = React.useState<any | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Set Default Owner: Qusai + Default Campaign
  React.useEffect(() => {
    if (!isOpen) return;
    if (owners.length > 0 && !assignedToId) {
      const qusai = owners.find(
        (o) => o.email?.toLowerCase() === "qusai@evolix.io" || o.name.toLowerCase().includes("qusai")
      );
      setAssignedToId(qusai ? qusai.id : owners[0].id);
    }
    if (serviceCatalogue.length === 0) {
      Promise.all([
        fetch("/api/settings/services").then((r) => r.json()).catch(() => null),
        fetch("/api/settings/third-party-services").then((r) => r.json()).catch(() => null),
      ]).then(([srvRes, tpRes]) => {
        if (srvRes?.success && Array.isArray(srvRes.data)) setServiceCatalogue(srvRes.data);
        if (tpRes?.success && Array.isArray(tpRes.data)) setThirdPartyCatalogue(tpRes.data);
      });
    }
  }, [isOpen, owners, campaigns, assignedToId, campaignId, serviceCatalogue.length]);

  const combinedRawPhone = React.useMemo(() => {
    const raw = phoneInput.trim();
    if (!raw) return "";
    if (raw.startsWith("+") || raw.startsWith("00")) return raw;
    return `${dialCode}${raw.replace(/[\s\-\(\)]/g, "")}`;
  }, [dialCode, phoneInput]);

  React.useEffect(() => {
    if (!combinedRawPhone || combinedRawPhone.length < 8) {
      setPhoneValidation({ isValid: false, e164: null, display: null });
      setDuplicateLead(null);
      return;
    }
    const res = normalizePhone(combinedRawPhone);
    setPhoneValidation({ isValid: res.isValid, e164: res.e164, display: res.display, error: res.error });

    if (res.isValid && res.e164) {
      const ctrl = new AbortController();
      fetch("/api/crm/leads/check-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: res.e164 }),
        signal: ctrl.signal,
      })
        .then((r) => r.json())
        .then((j) => {
          if (j.success && j.data?.existingLead) setDuplicateLead(j.data.existingLead);
          else setDuplicateLead(null);
        })
        .catch(() => {});
      return () => ctrl.abort();
    } else {
      setDuplicateLead(null);
    }
  }, [combinedRawPhone]);

  const resetForm = () => {
    setPhoneInput("");
    setEmail("");
    setName("");
    setCompanyName("");
    setContactType(ContactType.SALES_PROSPECT);
    setSalesStage(SalesStage.NEW);
    setPriority(LeadPriority.MEDIUM);
    setRequirement("");
    setMeetingStatus("");
    setPrototypeStatus("");
    setPrototypeUrl("");
    setPrototypeFile(null);
    setQuotationStatus("");
    setEstimatedValue("");
    setQuotedValueInr("");
    setNegotiatedValueInr("");
    setAgreedValueInr("");
    setReceivedAmountInr("");
    setAnnualAlternativeInr("");
    setServiceOpportunities([]);
    setCommercialNotes("");
    setLastContactDetail("");
    setLastContactDate("");
    setNextFollowUpDate("");
    setNextAction("");
    setDuplicateLead(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent, linkExisting = false) => {
    e.preventDefault();
    setErrorMsg(null);

    if (phoneInput.trim() && (!phoneValidation.isValid || !phoneValidation.e164)) {
      setErrorMsg(phoneValidation.error || "Please enter a valid phone number.");
      return;
    }
    if (!phoneInput.trim() && !email.trim()) {
      setErrorMsg("Enter a phone number or email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const commercialOptions: any[] = [];
      const primaryQuote = Number(quotedValueInr || estimatedValue || 0);
      if (primaryQuote > 0) {
        commercialOptions.push({
          billingModel: commercialModel,
          minInr: primaryQuote,
          maxInr: primaryQuote,
          status: quotationStatus || "Indicative",
          illustrativeDefault: true,
        });
      }
      if (annualAlternativeInr && Number(annualAlternativeInr) > 0 && commercialModel !== CommercialModel.ANNUAL) {
        commercialOptions.push({
          billingModel: CommercialModel.ANNUAL,
          minInr: Number(annualAlternativeInr),
          maxInr: Number(annualAlternativeInr),
          status: quotationStatus || "Alternative option",
          illustrativeDefault: false,
        });
      }

      const agreedNum = agreedValueInr ? Number(agreedValueInr) : null;
      const receivedNum = receivedAmountInr ? Number(receivedAmountInr) : 0;
      const outstandingNum = agreedNum && agreedNum > receivedNum ? agreedNum - receivedNum : 0;

      const res = await fetch("/api/crm/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phoneInput.trim() ? phoneValidation.e164 : null,
          email: email.trim() || null,
          campaignId: campaignId || null,
          name: name.trim() || null,
          companyName: companyName.trim() || null,
          contactType,
          salesStage,
          priority,
          assignedToId: assignedToId || null,
          requirement: requirement.trim() || null,
          meetingStatus: meetingStatus || null,
          prototypeStatus: prototypeStatus || null,
          prototypeUrl: prototypeUrl.trim() || null,
          quotationStatus: quotationStatus || null,
          commercialModel,
          estimatedValue: estimatedValue ? Number(estimatedValue) : null,
          quotedValueInr: quotedValueInr ? Number(quotedValueInr) : null,
          negotiatedValueInr: negotiatedValueInr ? Number(negotiatedValueInr) : null,
          agreedValueInr: agreedNum,
          receivedAmountInr: receivedNum,
          outstandingAmountInr: outstandingNum,
          commercialNotes: commercialNotes.trim() || null,
          lastContactDetail: lastContactDetail.trim() || null,
          lastContactDate: lastContactDate || null,
          nextFollowUpDate: nextFollowUpDate || null,
          nextAction: nextAction.trim() || null,
          commercialOptions,
          serviceOpportunities: serviceOpportunities
            .filter((op) => op.businessLabel.trim().length > 0)
            .map((op) => ({
              serviceItemId: op.serviceItemId || null,
              businessLabel: op.businessLabel.trim(),
              estimatedValue: op.estimatedValue ? Number(op.estimatedValue) : null,
              thirdPartyRequirements: op.thirdPartyItemIds.map((tpId) => {
                const tp = thirdPartyCatalogue.find((t) => t.id === tpId);
                return {
                  thirdPartyItemId: tpId,
                  customName: tp?.name || null,
                  billingMode: tp?.defaultBillingMode || "THIRD_PARTY_PASS_THROUGH",
                  estimatedInternalCost: tp?.defaultEstimatedCostInr ?? null,
                  estimatedClientCharge: tp?.defaultClientChargeInr ?? null,
                };
              }),
            })),
          linkExistingToCampaign: linkExisting,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || "Failed to create lead.");
      }

      if (prototypeFile && json.data?.lead?.id) {
        await fetch("/api/attachments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entityType: "LEAD",
            entityId: json.data.lead.id,
            fileName: prototypeFile.fileName,
            fileUrl: prototypeFile.fileUrl,
            fileType: prototypeFile.fileType || null,
            fileSize: null,
          }),
        }).catch(() => {});
      }

      resetForm();
      onSuccess(json.data);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="Add lead" tabIndex={-1} className="bg-[#faf9f5] dark:bg-[#141210] border border-[#ede8df] dark:border-stone-800 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412]">
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-white">
              Add lead
            </h2>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Enter a phone number or email. Add campaign and service details when relevant.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => handleSubmit(e, false)} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {duplicateLead && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 space-y-2">
              <div className="font-semibold">
                Duplicate Contact Detected: &ldquo;{duplicateLead.name}&rdquo; already uses this normalized phone number.
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={(e) => handleSubmit(e, true)}
                className="bg-white dark:bg-stone-900 text-xs"
              >
                <Link2 className="w-3.5 h-3.5 mr-1.5" />
                Link Existing Contact to This Campaign (No Duplicate Record)
              </Button>
            </div>
          )}

          {/* Mandatory Core: Phone & Campaign */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Phone / WhatsApp number
              </label>
              <div className="flex rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden">
                <select
                  aria-label="Country code"
                  value={dialCode}
                  onChange={(e) => setDialCode(e.target.value)}
                  className="bg-[#f5f2eb] dark:bg-stone-800 px-2 py-2 border-r border-stone-200 dark:border-stone-700 text-xs font-medium focus:outline-none"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.dialCode}>
                      {c.dialCode} ({c.code})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Phone / WhatsApp number"
                  placeholder="89790 53513"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="flex-1 px-3 py-2 bg-transparent focus:outline-none text-stone-900 dark:text-white font-mono"
                />
              </div>
              {phoneInput.length > 0 && (
                <p className={`text-[11px] mt-1 font-medium ${phoneValidation.isValid ? "text-emerald-600" : "text-rose-600"}`}>
                  {phoneValidation.isValid
                    ? `E.164: ${phoneValidation.e164} (${phoneValidation.display})`
                    : phoneValidation.error || "Enter valid phone digits"}
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Campaign (optional)
              </label>
              <div className="relative">
                <Target className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-400" />
                <select
                  value={campaignId}
                  onChange={(e) => setCampaignId(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-white"
                >
                  <option value="">
                    Manual enquiry
                  </option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.code}] {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <p className="text-xs text-stone-600">Enter a valid email address or phone number. The lead owner handles sales follow-up; project ownership is assigned separately after conversion.</p>
          <label className="block font-semibold text-stone-700 dark:text-stone-300">Email address
            <input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-stone-200 bg-white p-2 text-sm dark:border-stone-700 dark:bg-stone-900" />
          </label>

          {/* Client / Business Name + Optional Company */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Client or Business Name <span className="text-stone-400 font-normal">(Optional)</span>
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Abhishek or Azhar Institute"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Company Name <span className="text-stone-400 font-normal">(Optional)</span>
              </label>
              <div className="relative">
                <Building2 className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-400" />
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Optional brand or organization"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              </div>
            </div>
          </div>

          {/* Contact Type, Assigned Owner, Sales Stage, Priority */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Contact Type</label>
              <select
                value={contactType}
                onChange={(e) => setContactType(e.target.value as ContactType)}
                className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              >
                {CONTACT_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Lead owner</label>
              <select
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              >
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Sales Stage</label>
              <select
                value={salesStage}
                onChange={(e) => setSalesStage(e.target.value as SalesStage)}
                className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              >
                {ALL_SALES_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {SALES_STAGE_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as LeadPriority)}
                className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Project Requirement</label>
            <textarea
              rows={2}
              value={requirement}
              onChange={(e) => setRequirement(e.target.value)}
              placeholder="Project scope or enquiry requirement (optional — add anytime progressively)"
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
            />
          </div>

          {/* Multi-Service Opportunity & Third-Party Picker (CRM V3) */}
          <div className="p-3 rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-stone-800 dark:text-stone-200">
                Service Opportunities ({serviceOpportunities.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setServiceOpportunities((prev) => [
                    ...prev,
                    {
                      serviceItemId: serviceCatalogue[0]?.id || "",
                      businessLabel: serviceCatalogue[0]?.name || "",
                      estimatedValue: "",
                      thirdPartyItemIds: [],
                    },
                  ])
                }
                className="text-[11px] font-semibold text-[#c2410c] hover:underline"
              >
                + Add Service Opportunity
              </button>
            </div>
            {serviceOpportunities.length === 0 ? (
              <p className="text-[11px] text-stone-400">
                Optional: attach one or more agency services & third-party items (hosting, domains, ad funds) at creation or later in Lead Drawer.
              </p>
            ) : (
              <div className="space-y-2.5">
                {serviceOpportunities.map((op, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={op.serviceItemId}
                        onChange={(e) => {
                          const sid = e.target.value;
                          const matched = serviceCatalogue.find((s) => s.id === sid);
                          setServiceOpportunities((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? {
                                    ...row,
                                    serviceItemId: sid,
                                    businessLabel: matched ? matched.name : row.businessLabel,
                                  }
                                : row
                            )
                          );
                        }}
                        className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px]"
                      >
                        <option value="">Custom Service</option>
                        {serviceCatalogue.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="Opportunity / Brand Title"
                        value={op.businessLabel}
                        onChange={(e) =>
                          setServiceOpportunities((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, businessLabel: e.target.value } : row))
                          )
                        }
                        className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px]"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          placeholder="Est. INR"
                          value={op.estimatedValue}
                          onChange={(e) =>
                            setServiceOpportunities((prev) =>
                              prev.map((row, rIdx) => (rIdx === idx ? { ...row, estimatedValue: e.target.value } : row))
                            )
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setServiceOpportunities((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                          }
                          className="text-rose-500 text-[11px] px-1"
                          title="Remove row"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {thirdPartyCatalogue.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {thirdPartyCatalogue.slice(0, 8).map((tp) => {
                          const selected = op.thirdPartyItemIds.includes(tp.id);
                          return (
                            <button
                              key={tp.id}
                              type="button"
                              onClick={() =>
                                setServiceOpportunities((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx
                                      ? {
                                          ...row,
                                          thirdPartyItemIds: selected
                                            ? row.thirdPartyItemIds.filter((x) => x !== tp.id)
                                            : [...row.thirdPartyItemIds, tp.id],
                                        }
                                      : row
                                  )
                                )
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] border transition ${
                                selected
                                  ? "bg-[#2f2a24] text-white border-[#2f2a24]"
                                  : "bg-white dark:bg-stone-800 text-stone-600 border-stone-200 dark:border-stone-700"
                              }`}
                            >
                              {tp.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowProgressive(!showProgressive)}
            className="font-semibold text-[#c2410c] dark:text-orange-400 flex items-center gap-1.5 hover:underline"
          >
            {showProgressive ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {showProgressive
              ? "Hide Progressive Details"
              : "Show Meeting, Prototype, Commercial Pricing & Follow-up Fields"}
          </button>

          {showProgressive && (
            <div className="space-y-4 pt-3 border-t border-dashed border-[#ede8df] dark:border-stone-800">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Meeting Status</label>
                  <select
                    value={meetingStatus}
                    onChange={(e) => setMeetingStatus(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  >
                    <option value="">Not recorded</option>
                    <option value="Scheduled">Scheduled</option>
                    <option value="Completed">Completed</option>
                    <option value="Not completed">Not completed</option>
                    <option value="Attempted, unconfirmed">Attempted, unconfirmed</option>
                    <option value="Not applicable">Not applicable</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Prototype Status</label>
                  <select
                    value={prototypeStatus}
                    onChange={(e) => setPrototypeStatus(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  >
                    <option value="">Not confirmed</option>
                    <option value="Prepared, not shared">Prepared, not shared</option>
                    <option value="Prepared">Prepared</option>
                    <option value="Shared">Shared</option>
                    <option value="Not shared">Not shared</option>
                    <option value="Not applicable">Not applicable</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Quotation Status</label>
                  <input
                    value={quotationStatus}
                    onChange={(e) => setQuotationStatus(e.target.value)}
                    placeholder="Shared / Indicative / Agreed"
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Prototype Link</label>
                  <input
                    value={prototypeUrl}
                    onChange={(e) => setPrototypeUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Or Attach Prototype File <span className="text-stone-400 font-normal">(PDF / Image / Doc)</span>
                  </label>
                  <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 cursor-pointer hover:border-[#c2410c]">
                    <span className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300 truncate">
                      <Paperclip className="w-3.5 h-3.5 text-[#c2410c] shrink-0" />
                      {prototypeFile ? prototypeFile.fileName : "Choose prototype file..."}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = (evt) => {
                          if (evt.target?.result) {
                            setPrototypeFile({
                              fileName: file.name,
                              fileUrl: evt.target.result as string,
                              fileType: file.type || "application/octet-stream",
                            });
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Commercial Pricing Models */}
              <div className="p-3.5 rounded-xl bg-white dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 space-y-3">
                <span className="font-bold text-stone-800 dark:text-stone-200 block">Commercial Pricing</span>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Pricing Model</label>
                    <select
                      value={commercialModel}
                      onChange={(e) => setCommercialModel(e.target.value as CommercialModel)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    >
                      {Object.entries(COMMERCIAL_MODEL_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Estimated (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={estimatedValue}
                      onChange={(e) => setEstimatedValue(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Quotation Value (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={quotedValueInr}
                      onChange={(e) => setQuotedValueInr(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Negotiated (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={negotiatedValueInr}
                      onChange={(e) => setNegotiatedValueInr(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Agreed Contract (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={agreedValueInr}
                      onChange={(e) => setAgreedValueInr(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Received Payment (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={receivedAmountInr}
                      onChange={(e) => setReceivedAmountInr(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">
                      Alternative Annual Offer (INR/yr, optional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={annualAlternativeInr}
                      onChange={(e) => setAnnualAlternativeInr(e.target.value)}
                      placeholder="Stored separately — never summed with one-time"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">Commercial Pricing Notes</label>
                    <input
                      value={commercialNotes}
                      onChange={(e) => setCommercialNotes(e.target.value)}
                      placeholder="e.g. 60% advance, hosting extra"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                </div>
              </div>

              {/* Communications & Follow-ups */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Last Contact Date</label>
                  <input
                    type="date"
                    value={lastContactDate}
                    onChange={(e) => setLastContactDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Next Follow-Up Date</label>
                  <input
                    type="date"
                    value={nextFollowUpDate}
                    onChange={(e) => setNextFollowUpDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Next Action</label>
                  <input
                    value={nextAction}
                    onChange={(e) => setNextAction(e.target.value)}
                    placeholder="e.g. Send proposal"
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Latest Communication</label>
                <textarea
                  rows={2}
                  value={lastContactDetail}
                  onChange={(e) => setLastContactDetail(e.target.value)}
                  placeholder="Summary of latest call / WhatsApp message..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#ede8df] dark:border-stone-800">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSubmitting || (!phoneInput.trim() && !email.trim()) || (Boolean(phoneInput.trim()) && !phoneValidation.isValid) || Boolean(duplicateLead)}
            >
              {isSubmitting ? "Saving..." : "Create Lead"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
