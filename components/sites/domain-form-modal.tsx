"use client";

import {readDomainEvidence,saveDomainEvidence} from '@/lib/workflows/site-evidence';
import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { RenewalResponsibility, SslStatus } from "@prisma/client";

export interface DomainFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  initialData?: any;
  sites?: { id: string; name: string }[];
  isLoading?: boolean;
}

export function DomainFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  sites = [],
  isLoading = false,
}: DomainFormModalProps) {
  const isEditing = Boolean(initialData);
  const [saveError,setSaveError]=React.useState(""),[saving,setSaving]=React.useState(false);
  React.useEffect(()=>{if(!isOpen)setSaveError("")},[isOpen]);

  const [domainName, setDomainName] = React.useState("");
  const [registrar, setRegistrar] = React.useState("");
  const [dnsProvider, setDnsProvider] = React.useState("");
  const [renewalResponsibility, setRenewalResponsibility] =
    React.useState<RenewalResponsibility>(RenewalResponsibility.EVOLIX_AGENCY);
  const [autoRenew, setAutoRenew] = React.useState('UNKNOWN');
  const [sslExpiresAt,setSslExpiresAt]=React.useState(''),[renewalOwner,setRenewalOwner]=React.useState(''),[source,setSource]=React.useState(''),[verifiedAt,setVerifiedAt]=React.useState('');
  const [sslStatus, setSslStatus] = React.useState<SslStatus>(SslStatus.UNVERIFIED);
  const [expiresAt, setExpiresAt] = React.useState("");
  const [selectedSiteIds, setSelectedSiteIds] = React.useState<string[]>([]);
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (initialData) {
      setDomainName(initialData.domainName || "");
      setRegistrar(initialData.registrar || "");
      setDnsProvider(initialData.dnsProvider || "");
      setRenewalResponsibility(
        initialData.renewalResponsibility || RenewalResponsibility.EVOLIX_AGENCY
      );
      const evidence=readDomainEvidence(initialData.notes);setAutoRenew(evidence.autoRenew);setRenewalOwner(evidence.renewalOwner);setSource(evidence.source);setVerifiedAt(evidence.verifiedAt);setSslExpiresAt(initialData.sslExpiresAt?.slice(0,10)||'');
      setSslStatus(initialData.sslStatus || SslStatus.UNVERIFIED);
      setExpiresAt(
        initialData.expiresAt ? initialData.expiresAt.substring(0, 10) : ""
      );
      setSelectedSiteIds(
        initialData.siteLinks?.map((s: any) => s.siteId) || []
      );
      setNotes(readDomainEvidence(initialData.notes).notes);
    } else {
      setDomainName("");
      setRegistrar("");
      setDnsProvider("");
      setRenewalResponsibility(RenewalResponsibility.EVOLIX_AGENCY);
      setAutoRenew('UNKNOWN');setRenewalOwner('');setSource('');setVerifiedAt('');setSslExpiresAt('');
      setSslStatus(SslStatus.UNVERIFIED);
      setExpiresAt("");
      setSelectedSiteIds([]);
      setNotes("");
    }
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const payload: any = {
      domainName: domainName.toLowerCase().trim(),
      registrar: registrar.trim(),
      dnsProvider: dnsProvider.trim(),
      renewalResponsibility,
      autoRenew:autoRenew==='ENABLED',
      sslExpiresAt:sslExpiresAt?new Date(sslExpiresAt+'T00:00:00Z').toISOString():null,
      sslStatus,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      notes:saveDomainEvidence({kind:'EVOLIX_DOMAIN_EVIDENCE_V1',notes:notes.trim(),autoRenew:autoRenew as 'UNKNOWN'|'ENABLED'|'DISABLED',renewalOwner,source,verifiedAt}),
      siteIds: selectedSiteIds,
    };

    setSaveError("");setSaving(true);
    try {await onSubmit(payload);} catch(error) {setSaveError(error instanceof Error?error.message:"The save was not confirmed. Your input is retained; retry this form.")} finally {setSaving(false)}
  };

  const toggleSite = (siteId: string) => {
    if (selectedSiteIds.includes(siteId)) {
      setSelectedSiteIds(selectedSiteIds.filter((id) => id !== siteId));
    } else {
      setSelectedSiteIds([...selectedSiteIds, siteId]);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Domain Record" : "Register Domain & SSL Asset"}
      description="Track ownership, expiry dates, registrar info, and renewal responsibility."
      className="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {saveError&&<p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{saveError} Your input is retained. Review the fields and retry Save.</p>}
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Domain Name *
          </label>
          <Input
            placeholder="e.g. clientridge.io or mybrand.com"
            value={domainName}
            onChange={(e) => setDomainName(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Domain Registrar *
            </label>
            <Input
              placeholder="e.g. Namecheap, Cloudflare, GoDaddy"
              value={registrar}
              onChange={(e) => setRegistrar(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              DNS Provider *
            </label>
            <Input
              placeholder="e.g. Cloudflare, Route 53, Vercel"
              value={dnsProvider}
              onChange={(e) => setDnsProvider(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Renewal Responsibility
            </label>
            <Select
              value={renewalResponsibility}
              onChange={(e) =>
                setRenewalResponsibility(e.target.value as RenewalResponsibility)
              }
              options={[
                { value: RenewalResponsibility.EVOLIX_AGENCY, label: "Evolix Agency (We Renew)" },
                { value: RenewalResponsibility.CLIENT, label: "Client Responsible" },
                { value: RenewalResponsibility.SHARED, label: "Shared Agreement" },
                { value: RenewalResponsibility.THIRD_PARTY, label: "Third-Party Vendor" },
              ]}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              SSL Certificate Status
            </label>
            <Select
              value={sslStatus}
              onChange={(e) => setSslStatus(e.target.value as SslStatus)}
              options={[
                { value: SslStatus.ACTIVE_MANAGED, label: "Active Managed SSL" },
                { value: SslStatus.EXPIRING_SOON, label: "Expiring Soon (<30d)" },
                { value: SslStatus.EXPIRED, label: "Expired (Critical)" },
                { value: SslStatus.SELF_SIGNED, label: "Self-Signed" },
                { value: SslStatus.UNCONFIGURED, label: "Unconfigured" },
                { value: SslStatus.UNVERIFIED, label: "Unverified (Default)" },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Domain expiry
            </label>
            <Input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>

          <label className="text-xs font-medium">Recorded auto-renew setting<select aria-label="Recorded auto-renew setting" className="block w-full rounded border p-2" value={autoRenew} onChange={e=>setAutoRenew(e.target.value)}><option value="UNKNOWN">Unknown — not checked</option><option value="ENABLED">Recorded enabled</option><option value="DISABLED">Recorded disabled</option></select></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium">SSL certificate expiry<Input aria-label="SSL certificate expiry" type="date" value={sslExpiresAt} onChange={e=>setSslExpiresAt(e.target.value)}/></label><label className="text-xs font-medium">Renewal owner<Input value={renewalOwner} onChange={e=>setRenewalOwner(e.target.value)} maxLength={200}/></label><label className="text-xs font-medium">Verification source<Input value={source} onChange={e=>setSource(e.target.value)} maxLength={1000}/></label><label className="text-xs font-medium">Last registrar verification<Input type="date" value={verifiedAt} onChange={e=>setVerifiedAt(e.target.value)}/></label></div><p className="text-xs text-stone-600">A recorded renewal date or enabled setting is not confirmation that renewal was paid. Keep source and review date with the record.</p>

        {/* Link to Sites */}
        {sites.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
              Link to Sites / Products
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-stone-50 dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800">
              {sites.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSite(s.id)}
                  className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-colors ${
                    selectedSiteIds.includes(s.id)
                      ? "bg-[#ea580c] text-white"
                      : "bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Notes
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. DNS proxy managed via Cloudflare account."
            className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-200 dark:border-stone-800">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading||saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white"
            disabled={isLoading||saving}
          >
            {isLoading ? "Saving..." : isEditing ? "Update Domain" : "Register Domain"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
