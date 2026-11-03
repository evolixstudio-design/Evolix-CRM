"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  SiteType,
  SiteVerificationStatus,
  SiteHealthStatus,
} from "@prisma/client";
import { Globe, Server, ShieldCheck } from "lucide-react";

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
      title={isEditing ? "Edit Site / Product" : "Register New Site or Internal Product"}
      description="Track deployments, environments, domains, and health monitoring."
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Site / Product Name *
          </label>
          <Input
            placeholder="e.g. ClientRidge SaaS or Evolix OS Portal"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Primary URL *
          </label>
          <Input
            type="url"
            placeholder="https://clientridge.io or https://client.example.com"
            value={primaryUrl}
            onChange={(e) => setPrimaryUrl(e.target.value)}
            required
          />
        </div>

        {/* Product Type & Internal Toggle */}
        <div className="p-3.5 rounded-2xl bg-[#fff7ed]/50 dark:bg-stone-900 border border-[#fed7aa] dark:border-stone-800 space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isInternalProduct"
              checked={isInternalProduct}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsInternalProduct(checked);
                if (checked) {
                  setSiteType(SiteType.INTERNAL_PRODUCT);
                  setClientId("");
                }
              }}
              className="rounded text-[#ea580c] focus:ring-[#ea580c]"
            />
            <label
              htmlFor="isInternalProduct"
              className="text-xs font-bold text-stone-900 dark:text-stone-100 cursor-pointer"
            >
              Internal Agency Product / Proprietary Asset
            </label>
          </div>
          <p className="text-[11px] text-stone-500">
            Internal products (e.g. ClientRidge, Evolix CRM) are owned directly by Evolix Agency and have no client billing dependencies.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Site Category
            </label>
            <Select
              value={siteType}
              onChange={(e) => setSiteType(e.target.value as SiteType)}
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
          </div>

          {!isInternalProduct && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Associated Client
              </label>
              <Select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                options={[
                  { value: "", label: "No Client Associated" },
                  ...clients.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Associated CRM Project
            </label>
            <Select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              options={[
                { value: "", label: "No Project Link" },
                ...projects.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Initial Verification Status
            </label>
            <Select
              value={verificationStatus}
              onChange={(e) =>
                setVerificationStatus(e.target.value as SiteVerificationStatus)
              }
              options={[
                { value: SiteVerificationStatus.UNVERIFIED, label: "Unverified (Default)" },
                { value: SiteVerificationStatus.VERIFIED, label: "Verified Active" },
                { value: SiteVerificationStatus.FAILED, label: "Verification Failed" },
              ]}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Health Check Ping URL (HTTPS Only)
          </label>
          <Input
            type="url"
            placeholder="e.g. https://clientridge.io/api/health"
            value={healthCheckUrl}
            onChange={(e) => setHealthCheckUrl(e.target.value)}
          />
          <p className="text-[10px] text-stone-400 mt-1">
            SSRF-protected endpoint verified via DNS lookup and public IP check.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief overview of the site purpose, architecture, or tech stack..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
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
            {isLoading ? "Saving..." : isEditing ? "Update Site" : "Create Site"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
