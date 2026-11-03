"use client";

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

  const [domainName, setDomainName] = React.useState("");
  const [registrar, setRegistrar] = React.useState("");
  const [dnsProvider, setDnsProvider] = React.useState("");
  const [renewalResponsibility, setRenewalResponsibility] =
    React.useState<RenewalResponsibility>(RenewalResponsibility.EVOLIX_AGENCY);
  const [autoRenew, setAutoRenew] = React.useState(true);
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
      setAutoRenew(Boolean(initialData.autoRenew));
      setSslStatus(initialData.sslStatus || SslStatus.UNVERIFIED);
      setExpiresAt(
        initialData.expiresAt ? initialData.expiresAt.substring(0, 10) : ""
      );
      setSelectedSiteIds(
        initialData.siteLinks?.map((s: any) => s.siteId) || []
      );
      setNotes(initialData.notes || "");
    } else {
      setDomainName("");
      setRegistrar("");
      setDnsProvider("");
      setRenewalResponsibility(RenewalResponsibility.EVOLIX_AGENCY);
      setAutoRenew(true);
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
      autoRenew,
      sslStatus,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      notes: notes.trim() || null,
      siteIds: selectedSiteIds,
    };

    await onSubmit(payload);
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
              Expiration Date
            </label>
            <Input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>

          <div className="flex items-center pt-6">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={autoRenew}
                onChange={(e) => setAutoRenew(e.target.checked)}
                className="rounded text-[#ea580c] focus:ring-[#ea580c]"
              />
              <span>Auto-Renew Enabled at Registrar</span>
            </label>
          </div>
        </div>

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
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white"
            disabled={isLoading}
          >
            {isLoading ? "Saving..." : isEditing ? "Update Domain" : "Register Domain"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
