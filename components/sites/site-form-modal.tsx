"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  SiteType,
  SiteVerificationStatus,
} from "@prisma/client";

export interface SiteFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  initialData?: any;
  clients?: { id: string; name: string }[];
  projects?: { id: string; name: string }[];
  isLoading?: boolean;
}

export function SiteFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  clients = [],
  projects = [],
  isLoading = false,
}: SiteFormModalProps) {
  const isEditing = Boolean(initialData);

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [primaryUrl, setPrimaryUrl] = React.useState("");
  const [siteType, setSiteType] = React.useState<SiteType>(SiteType.CLIENT_PROJECT);
  const [isInternalProduct, setIsInternalProduct] = React.useState(false);
  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [healthCheckUrl, setHealthCheckUrl] = React.useState("");
  const [verificationStatus, setVerificationStatus] =
    React.useState<SiteVerificationStatus>(SiteVerificationStatus.UNVERIFIED);

  React.useEffect(() => {
    if (initialData) {
      setName(initialData.name || "");
      setDescription(initialData.description || "");
      setPrimaryUrl(initialData.primaryUrl || "");
      setSiteType(initialData.siteType || SiteType.CLIENT_PROJECT);
      setIsInternalProduct(Boolean(initialData.isInternalProduct));
      setClientId(initialData.clientId || "");
      setProjectId(initialData.projectId || "");
      setHealthCheckUrl(initialData.healthCheckUrl || "");
      setVerificationStatus(
        initialData.verificationStatus || SiteVerificationStatus.UNVERIFIED
      );
    } else {
      setName("");
      setDescription("");
      setPrimaryUrl("");
      setSiteType(SiteType.CLIENT_PROJECT);
      setIsInternalProduct(false);
      setClientId("");
      setProjectId("");
      setHealthCheckUrl("");
      setVerificationStatus(SiteVerificationStatus.UNVERIFIED);
    }
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const payload: any = {
      name,
      description: description.trim() || null,
      primaryUrl,
      siteType: isInternalProduct ? SiteType.INTERNAL_PRODUCT : siteType,
      isInternalProduct,
      clientId: isInternalProduct ? null : clientId || null,
      projectId: projectId || null,
      healthCheckUrl: healthCheckUrl.trim() || null,
      verificationStatus,
    };

    await onSubmit(payload);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Site" : "Add Site"}
      description="Link a website to its client. Optional technical settings can be added when needed."
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
        <Input
          id="site-name"
          label="Site name *"
          aria-label="Site name *"
          placeholder="e.g. Client website"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          required
        />
        <div>
          <Input
            id="site-primary-url"
            label="Website URL *"
            aria-label="Website URL *"
            type="url"
            placeholder="https://example.com"
            value={primaryUrl}
            onChange={(event) => setPrimaryUrl(event.target.value)}
            required
            aria-describedby="site-url-help"
          />
          <p id="site-url-help" className="mt-1 text-xs text-stone-500">Use the full address, including the primary domain. Domain registrations and hosting records are managed from the site details.</p>
        </div>
        {!isInternalProduct && (
          <Select
            id="site-client"
            label="Client"
            aria-label="Client"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            options={[{ value: "", label: "No client linked" }, ...clients.map((client) => ({ value: client.id, label: client.name }))]}
          />
        )}
        <div>
          <Select
            id="site-verification"
            label="Recorded verification"
            aria-label="Recorded verification"
            value={verificationStatus}
            onChange={(event) => setVerificationStatus(event.target.value as SiteVerificationStatus)}
            options={[
              { value: SiteVerificationStatus.UNVERIFIED, label: "Not verified" },
              { value: SiteVerificationStatus.VERIFIED, label: "Verified (manual record)" },
              { value: SiteVerificationStatus.FAILED, label: "Failed (manual record)" },
            ]}
            aria-describedby="site-verification-help"
          />
          <p id="site-verification-help" className="mt-1 text-xs text-stone-500">This saved record does not establish current uptime, SSL validity or a successful health check.</p>
        </div>
        <div>
          <label htmlFor="site-description" className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">Notes (optional)</label>
          <textarea
            id="site-description"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Maintenance notes or useful context"
            className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
          />
        </div>
        <details className="rounded-xl border border-stone-200 dark:border-stone-800 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-stone-900 dark:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">Advanced settings (optional)</summary>
          <div className="mt-4 space-y-4">
            <div className="flex items-start gap-2">
              <input
                type="checkbox"
                id="isInternalProduct"
                checked={isInternalProduct}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setIsInternalProduct(checked);
                  if (checked) {
                    setSiteType(SiteType.INTERNAL_PRODUCT);
                    setClientId("");
                  }
                }}
                className="mt-0.5 rounded text-[#ea580c] focus:ring-[#ea580c]"
              />
              <div>
                <label htmlFor="isInternalProduct" className="text-xs font-semibold text-stone-700 dark:text-stone-300 cursor-pointer">Internal Evolix product</label>
                <p className="mt-1 text-xs text-stone-500">Use for an Evolix-owned site without a client association.</p>
              </div>
            </div>
            <Select
              id="site-category"
              label="Site category"
            aria-label="Site category"
              value={siteType}
              onChange={(event) => setSiteType(event.target.value as SiteType)}
              disabled={isInternalProduct}
              options={[
                { value: SiteType.INTERNAL_PRODUCT, label: "Internal Product / SaaS" },
                { value: SiteType.CLIENT_PROJECT, label: "Client Project Website" },
                { value: SiteType.CLIENT_PORTAL, label: "Client Portal" },
                { value: SiteType.ECOMMERCE, label: "E-Commerce Storefront" },
                { value: SiteType.WEB_APP, label: "Web Application" },
                { value: SiteType.MOBILE_BACKEND, label: "Mobile API Backend" },
                { value: SiteType.OTHER, label: "Other Site" },
              ]}
            />
            <Select
              id="site-project"
              label="Linked CRM project"
            aria-label="Linked CRM project"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              options={[{ value: "", label: "No project linked" }, ...projects.map((project) => ({ value: project.id, label: project.name }))]}
            />
            <div>
              <Input
                id="site-health-url"
                label="Health check URL (optional)"
            aria-label="Health check URL (optional)"
                type="url"
                placeholder="https://example.com/api/health"
                value={healthCheckUrl}
                onChange={(event) => setHealthCheckUrl(event.target.value)}
                aria-describedby="site-health-help"
              />
              <p id="site-health-help" className="mt-1 text-xs text-stone-500">Optional HTTPS endpoint for health checks. Saving this form does not run a check.</p>
            </div>
          </div>
        </details>
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-200 dark:border-stone-800">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white"
            disabled={isLoading}
          >
            {isLoading ? "Saving..." : isEditing ? "Update Site" : "Create Site"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
