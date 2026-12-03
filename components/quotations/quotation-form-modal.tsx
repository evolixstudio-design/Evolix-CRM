"use client";

import * as React from "react";
import {useDialogFocus} from '@/components/ui/use-dialog-focus';
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { QuotationItem, QuotationItemData, QuotationStatus } from "@/types/quotation";
import { Plus, Trash2, Zap, X, Check, Globe, Share2, Code2, Sliders } from "lucide-react";
import { PhoneInput } from "@/components/ui/phone-input";
import { QUOTATION_TEMPLATES, QuotationTemplate } from "@/lib/quotation-templates";

export interface QuotationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  quotation?: QuotationItem | null;
  leads: { id: string; name: string; companyName?: string | null; company?: string | null; email?: string | null; phone?: string | null }[];
  isLoading?: boolean;
}

export function QuotationFormModal({
  isOpen,
  onClose,
  onSubmit,
  quotation,
  leads = [],
  isLoading = false,
}: QuotationFormModalProps) {
  const dialog=useDialogFocus(isOpen,onClose);
  const isEditing = Boolean(quotation);

  // Active Template
  const [selectedTemplateId, setSelectedTemplateId] = React.useState<string>("");
  const [serviceCategory, setServiceCategory] = React.useState<"WEBSITE" | "SOCIAL_MEDIA" | "SOFTWARE" | "CUSTOM">("WEBSITE");

  // Client Details
  const [leadId, setLeadId] = React.useState("");
  const [contactName, setContactName] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [clientLocation, setClientLocation] = React.useState("");

  // Prepared By details
  const [preparedByName, setPreparedByName] = React.useState("");
  const [preparedByDesignation, setPreparedByDesignation] = React.useState("Business Consultant");
  const [preparedByContact, setPreparedByContact] = React.useState("");

  // Package Metadata
  const [serviceTitle, setServiceTitle] = React.useState("Service quotation");
  const [packageName, setPackageName] = React.useState("");
  const [estimatedTimeline, setEstimatedTimeline] = React.useState("");
  const [revisions, setRevisions] = React.useState("");
  const [deliverablesSummary, setDeliverablesSummary] = React.useState("");
  const [status, setStatus] = React.useState<QuotationStatus>(QuotationStatus.DRAFT);
  const [currency, setCurrency] = React.useState("INR");
  const [taxRate,setTaxRate]=React.useState("0");
  const [discountAmount, setDiscountAmount] = React.useState("0");
  const [validUntil, setValidUntil] = React.useState("");
  const [terms, setTerms] = React.useState("");

  // Items List
  const [items, setItems] = React.useState<QuotationItemData[]>([]);

  // Apply Template Preset
  const applyTemplate = React.useCallback((tpl: QuotationTemplate) => {
    setSelectedTemplateId(tpl.id);
    setServiceCategory(tpl.category);
    setServiceTitle(tpl.title);
    setPackageName(tpl.packageName);
    setEstimatedTimeline(tpl.estimatedTimeline);
    setRevisions(tpl.revisions);
    setDeliverablesSummary(tpl.deliverablesSummary);
    setTerms(tpl.terms.join("\n"));

    // Map template deliverables into editable line items
    const templateItems: QuotationItemData[] = tpl.items.map((it, idx) => ({
      description: it.deliverable,
      quantity: 1,
      unitRate: idx === 0 ? tpl.defaultAmount : 0, // Primary fee on item 1, others included
    }));
    setItems(templateItems);
  }, []);

  React.useEffect(() => {
    if (quotation) {
      setLeadId(quotation.leadId || "");
      setContactName(quotation.contactName || "");
      setCompanyName(quotation.companyName || "");
      setEmail(quotation.email || "");
      setPhone(quotation.phone || "");
      setStatus(quotation.status || QuotationStatus.DRAFT);
      setCurrency(quotation.currency || "INR");
      setTaxRate(String(quotation.taxRate||0));
      setDiscountAmount(String(quotation.discountAmount || 0));
      setValidUntil(quotation.validUntil ? quotation.validUntil.split("T")[0] : "");
      setTerms(quotation.terms || "");

      // Try reading metadata from notes
      try {
        if (quotation.notes && quotation.notes.startsWith("{")) {
          const meta = JSON.parse(quotation.notes);
          if (meta.serviceTitle) setServiceTitle(meta.serviceTitle);
          if (meta.packageName) setPackageName(meta.packageName);
          if (meta.estimatedTimeline) setEstimatedTimeline(meta.estimatedTimeline);
          if (meta.revisions) setRevisions(meta.revisions);
          if (meta.deliverablesSummary) setDeliverablesSummary(meta.deliverablesSummary);
          if (meta.clientLocation) setClientLocation(meta.clientLocation);
          if (meta.preparedByName) setPreparedByName(meta.preparedByName);
          if (meta.preparedByDesignation) setPreparedByDesignation(meta.preparedByDesignation);
          if (meta.preparedByContact) setPreparedByContact(meta.preparedByContact);
          if (meta.templateId) setSelectedTemplateId(meta.templateId);
        }
      } catch (e) {
        // fallback
      }

      setItems(
        quotation.items && quotation.items.length > 0
          ? quotation.items
          : [{ description: "", quantity: 1, unitRate: 0 }]
      );
    } else if (isOpen) {
      // Default new quotation
      setSelectedTemplateId("");setServiceCategory("CUSTOM");setServiceTitle("Service quotation");setPackageName("");setEstimatedTimeline("");setRevisions("");setDeliverablesSummary("");setTerms("");setItems([{description:"",quantity:1,unitRate:0}]);

      setLeadId("");
      setContactName("");
      setCompanyName("");
      setEmail("");
      setPhone("");
      setClientLocation("");
      setPreparedByName("");
      setPreparedByDesignation("Business Consultant");
      setPreparedByContact("");
      setStatus(QuotationStatus.DRAFT);
      setCurrency("INR");setTaxRate("0");
      setDiscountAmount("0");
      const defaultValid = new Date();
      defaultValid.setDate(defaultValid.getDate() + 15);
      setValidUntil(defaultValid.toISOString().split("T")[0]);
    }
  }, [quotation, isOpen, applyTemplate]);

  if (!isOpen) return null;

  const handleLeadSelect = (selectedId: string) => {
    setLeadId(selectedId);
    if (selectedId) {
      const selectedLead = leads.find((l) => l.id === selectedId);
      if (selectedLead) {
        setContactName(selectedLead.name || "");
        setCompanyName(selectedLead.companyName || selectedLead.company || "");
        setEmail(selectedLead.email || "");
        setPhone(selectedLead.phone || "");
      }
    }
  };

  const handleAddItem = () => {
    setItems((prev) => [...prev, { description: "", quantity: 1, unitRate: 0 }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof QuotationItemData, value: any) => {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  // Preview only; server validates and stores monetary amounts.
  const calculatedSubtotal = items.reduce((acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.unitRate) || 0), 0);
  const discountNum = parseFloat(discountAmount) || 0;
  const calculatedTotal = Math.max(0, calculatedSubtotal - discountNum) * (1 + (Number(taxRate)||0) / 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prepare extended metadata to persist in notes JSON
    const matchingTpl = QUOTATION_TEMPLATES.find((t) => t.id === selectedTemplateId);
    let existingMeta:Record<string,unknown>={};try{if(quotation?.notes?.startsWith("{"))existingMeta=JSON.parse(quotation.notes)}catch{}

    const changedTemplate = matchingTpl && existingMeta.templateId !== matchingTpl.id;
    const notesMetadata = {
      ...existingMeta,
      templateId: selectedTemplateId,
      serviceTitle,
      packageName,
      estimatedTimeline,
      revisions,
      deliverablesSummary,
      clientLocation,
      preparedByName,
      preparedByDesignation,
      preparedByContact,
      milestones: changedTemplate ? matchingTpl.milestones : existingMeta.milestones ?? matchingTpl?.milestones,
      features: changedTemplate ? matchingTpl.features : existingMeta.features ?? matchingTpl?.features,
      suitableFor: changedTemplate ? matchingTpl.suitableFor : existingMeta.suitableFor ?? matchingTpl?.suitableFor,
      importantNotes: changedTemplate ? matchingTpl.importantNotes : existingMeta.importantNotes ?? matchingTpl?.importantNotes,
      optionalIntegrations: changedTemplate ? matchingTpl.optionalIntegrations : existingMeta.optionalIntegrations ?? matchingTpl?.optionalIntegrations,
      clientRequirements: changedTemplate ? matchingTpl.clientRequirements : existingMeta.clientRequirements ?? matchingTpl?.clientRequirements,
      termsList: terms ? terms.split("\n").filter((t) => t.trim().length > 0) : matchingTpl?.terms||[],
    };

    const payload = {
      leadId: leadId || null,
      contactName,
      companyName: companyName || null,
      email: email || null,
      phone: phone || null,
      status,
      currency,
      discountAmount: discountNum,
      taxRate: Number(taxRate)||0,
      validUntil: validUntil ? new Date(validUntil).toISOString() : null,
      terms: terms || null,
      notes: JSON.stringify(notesMetadata),
      items: items.map((it) => ({
        description: it.description,
        quantity: Number(it.quantity) || 1,
        unitRate: Number(it.unitRate) || 0,
      })),
    };

    await onSubmit(payload);
  };

  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={isEditing?'Edit quotation':'New quotation'} tabIndex={-1} className="fixed inset-0 z-40 flex justify-end bg-slate-950/30 backdrop-blur-[2px] transition-all">
      {/* Slide-over Container: Spans cleanly from sidebar to right edge */}
      <div className="w-full max-w-4xl lg:max-w-5xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
        
        {/* Header */}
        <div className="p-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-950/50">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">
              {isEditing ? `Edit Quotation #${quotation?.quotationNumber}` : "Create Business Quotation"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a service package preset or customize deliverables, pricing, and terms.
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          
          <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Use a service template (optional · replaces line items)</summary>          {/* STEP 1: SERVICE CATEGORY & PACKAGE PRESET SELECTOR */}
          <div className="space-y-3 bg-slate-50 dark:bg-slate-950/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5 text-amber-600" />
                Select Service Package Template
              </span>
              <span className="text-[10px] font-bold text-amber-800 dark:text-amber-400 bg-amber-100/80 dark:bg-amber-950/80 px-2 py-0.5 rounded-full">
                Pre-fills Deliverables & Scope
              </span>
            </div>

            {/* Category Filter Tabs */}
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setServiceCategory("WEBSITE")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  serviceCategory === "WEBSITE"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Website Development (5 Packages)
              </button>

              <button
                type="button"
                onClick={() => setServiceCategory("SOCIAL_MEDIA")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  serviceCategory === "SOCIAL_MEDIA"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <Share2 className="h-3.5 w-3.5" />
                Social Media Management (3 Options)
              </button>

              <button
                type="button"
                onClick={() => setServiceCategory("SOFTWARE")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  serviceCategory === "SOFTWARE"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Custom Software
              </button>
            </div>

            {/* Package Cards List */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {QUOTATION_TEMPLATES.filter((t) => t.category === serviceCategory).map((tpl) => {
                const isSelected = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className={`p-3 rounded-xl text-left border transition-all relative ${
                      isSelected
                        ? "bg-amber-50/70 border-amber-500 dark:bg-amber-950/40 dark:border-amber-500 ring-2 ring-amber-500/20 shadow-sm"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute top-2.5 right-2.5 h-4 w-4 rounded-full bg-amber-600 text-white flex items-center justify-center">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                    <div className="text-xs font-black text-slate-900 dark:text-white mb-0.5">
                      {tpl.packageName}
                    </div>
                    <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mb-1">
                      ₹{tpl.defaultAmount.toLocaleString("en-IN")} &bull; {tpl.estimatedTimeline}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {tpl.deliverablesSummary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

</details>
          {/* STEP 2: LEAD SELECTION & CLIENT METADATA */}
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Client & Recipient Information
              </span>
              <div className="w-60">
                <Select
                  value={leadId}
                  onChange={(e) => handleLeadSelect(e.target.value)}
                  options={[
                    { label: "Auto-fill from CRM Lead...", value: "" },
                    ...leads.map((l) => ({ label: `${l.name} (${l.company || "No Company"})`, value: l.id })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Contact Person Name *"
                placeholder="e.g. Aarav Mehta"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                required
              />
              <Input
                label="Client / Company Name"
                placeholder="e.g. Mehta Interior Studio"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Email Address"
                type="email"
                placeholder="client@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <PhoneInput
                label="Phone Number"
                placeholder="90817 32399"
                value={phone}
                onChange={(val) => setPhone(val)}
              />
              <Input
                label="Client Location"
                placeholder="e.g. Indore, Madhya Pradesh"
                value={clientLocation}
                onChange={(e) => setClientLocation(e.target.value)}
              />
            </div>
          </div>

          {/* STEP 3: SCOPE OF WORK & ITEMIZED DELIVERABLES */}
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                  Scope of Work & Deliverables *
                </span>
                <p className="text-[10px] text-slate-500">
                  Edit descriptions, customize scope, or remove any deliverable not needed.
                </p>
              </div>

              <Button variant="outline" size="sm" type="button" onClick={handleAddItem} className="h-7 text-xs">
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Custom Deliverable
              </Button>
            </div>

            <div className="space-y-2 bg-slate-50 dark:bg-slate-950/50 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <div className="col-span-1 text-center font-bold text-xs text-slate-400">
                    #{idx + 1}
                  </div>

                  <div className="col-span-6">
                    <input
                      type="text"
                      placeholder="Deliverable Name (e.g. Strategy & UI/UX)..."
                      value={it.description}
                      onChange={(e) => handleItemChange(idx, "description", e.target.value)}
                      required
                      className="w-full text-xs font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                  </div>

                  <div className="col-span-4">
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">₹</span>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="0 (Included)"
                        value={it.unitRate}
                        onChange={(e) => handleItemChange(idx, "unitRate", parseFloat(e.target.value) || 0)}
                        className="w-full text-xs font-bold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-6 p-2 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                      />
                    </div>
                  </div>

                  <div className="col-span-1 flex items-center justify-end">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                        title="Remove deliverable"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Currency<select aria-label="Quotation currency" value={currency} onChange={e=>setCurrency(e.target.value)} className="mt-1 block w-full rounded border p-2">{Array.from(new Set([currency,'INR','USD','EUR','GBP'])).map(code=><option key={code}>{code}</option>)}</select></label><label className="text-sm">Applicable tax rate (%)<input aria-label="Quotation tax rate" type="number" min="0" max="100" step="0.01" value={taxRate} onChange={e=>setTaxRate(e.target.value)} className="mt-1 block w-full rounded border p-2"/><span className="text-xs text-stone-500">Use the reviewed rate for this quotation. No tax is added by default.</span></label></div>
            {/* COMMERCIALS & TOTAL AMOUNT SUMMARY (ZERO GST) */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Fixed discount ({currency}, optional)
                </span>
                <div className="relative w-44">
                  <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-full text-xs font-bold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-6 p-1.5 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="text-right space-y-1">
                <div className="text-xs text-slate-500">
                  Professional Fees: <span className="font-semibold text-slate-800 dark:text-slate-200">{currency} {calculatedSubtotal.toLocaleString("en-IN")}</span>
                </div>
                {discountNum > 0 && (
                  <div className="text-xs text-rose-600 font-medium">
                    Discount: -{currency} {discountNum.toLocaleString("en-IN")}
                  </div>
                )}
                <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white border-t border-amber-500 pt-1">
                  TOTAL: <span className="text-amber-600 dark:text-amber-400">{currency} {calculatedTotal.toLocaleString("en-IN")}</span>
                </div>
                <div className="text-[10px] text-slate-400 font-medium">Saved rates and totals are validated by the server</div>
              </div>
            </div>
          </div>

          {/* STEP 4: PROJECT DELIVERY & CONSULTANT INFO */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <Input
              label="Estimated Timeline"
              placeholder="e.g. 30 Working Days"
              value={estimatedTimeline}
              onChange={(e) => setEstimatedTimeline(e.target.value)}
            />
            <Input
              label="Revisions Included"
              placeholder="e.g. 2 Rounds"
              value={revisions}
              onChange={(e) => setRevisions(e.target.value)}
            />
            <Input
              label="Valid Until Date"
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
            />
          </div>

          {/* Prepared By Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <Input
              label="Prepared By Name"
              placeholder="e.g. Saifuddin"
              value={preparedByName}
              onChange={(e) => setPreparedByName(e.target.value)}
            />
            <Input
              label="Designation"
              placeholder="e.g. Business Consultant"
              value={preparedByDesignation}
              onChange={(e) => setPreparedByDesignation(e.target.value)}
            />
            <Input
              label="Contact Number / Email"
              placeholder="e.g. +91 90817 32399"
              value={preparedByContact}
              onChange={(e) => setPreparedByContact(e.target.value)}
            />
          </div>

          {/* General Terms & Conditions */}
          <div className="space-y-1.5 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
              General Terms & Conditions
            </label>
            <textarea
              rows={4}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-900"
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={isLoading} className="bg-slate-900 dark:bg-white dark:text-slate-900 text-white font-bold px-6">
              {isLoading ? "Generating..." : isEditing ? "Save Changes" : "Create Quotation"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
