"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ComponentType, SiteVerificationStatus } from "@prisma/client";

export interface ComponentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteId: string;
  environments?: { id: string; name: string }[];
  credentials?: { id: string; accountTitle: string }[];
  onSubmit: (formData: any) => Promise<void>;
  initialData?: any;
  isLoading?: boolean;
}

export function ComponentFormModal({
  isOpen,
  onClose,
  siteId,
  environments = [],
  credentials = [],
  onSubmit,
  initialData,
  isLoading = false,
}: ComponentFormModalProps) {
  const isEditing = Boolean(initialData);

  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<ComponentType>(
    ComponentType.FRONTEND_HOSTING
  );
  const [provider, setProvider] = React.useState("");
  const [environmentId, setEnvironmentId] = React.useState("");
  const [serviceUrl, setServiceUrl] = React.useState("");
  const [dashboardUrl, setDashboardUrl] = React.useState("");
  const [repositoryUrl, setRepositoryUrl] = React.useState("");
  const [linkedCredentialId, setLinkedCredentialId] = React.useState("");
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (initialData) {
      setName(initialData.name || "");
      setType(initialData.type || ComponentType.FRONTEND_HOSTING);
      setProvider(initialData.provider || "");
      setEnvironmentId(initialData.environmentId || "");
      setServiceUrl(initialData.serviceUrl || "");
      setDashboardUrl(initialData.dashboardUrl || "");
      setRepositoryUrl(initialData.repositoryUrl || "");
      setLinkedCredentialId(initialData.linkedCredentialId || "");
      setNotes(initialData.notes || "");
    } else {
      setName("");
      setType(ComponentType.FRONTEND_HOSTING);
      setProvider("");
      setEnvironmentId("");
      setServiceUrl("");
      setDashboardUrl("");
      setRepositoryUrl("");
      setLinkedCredentialId("");
      setNotes("");
    }
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const payload: any = {
      siteId,
      environmentId: environmentId || null,
      name,
      type,
      provider,
      serviceUrl: serviceUrl.trim() || null,
      dashboardUrl: dashboardUrl.trim() || null,
      repositoryUrl: repositoryUrl.trim() || null,
      linkedCredentialId: linkedCredentialId || null,
      notes: notes.trim() || null,
      status: SiteVerificationStatus.UNVERIFIED,
    };

    await onSubmit(payload);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Component" : "Register Infrastructure Component"}
      description="Add a hosting service, database, bucket, or worker to this site."
      className="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Component Name *
            </label>
            <Input
              placeholder="e.g. Next.js Frontend"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Component Type *
            </label>
            <Select
              value={type}
              onChange={(e) => setType(e.target.value as ComponentType)}
              options={[
                { value: ComponentType.FRONTEND_HOSTING, label: "Frontend Hosting" },
                { value: ComponentType.BACKEND_HOSTING, label: "Backend API Hosting" },
                { value: ComponentType.DATABASE, label: "Database / Cluster" },
                { value: ComponentType.STORAGE_BUCKET, label: "Storage Bucket (S3/R2)" },
                { value: ComponentType.REPOSITORY, label: "Git Repository" },
                { value: ComponentType.DNS_SERVICE, label: "DNS / CDN Service" },
                { value: ComponentType.EMAIL_SERVICE, label: "Transactional Email" },
                { value: ComponentType.AUTH_PROVIDER, label: "Auth Provider" },
                { value: ComponentType.BACKGROUND_WORKER, label: "Background Queue/Worker" },
                { value: ComponentType.EXTERNAL_API, label: "External API Integration" },
                { value: ComponentType.OTHER, label: "Other Component" },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Provider *
            </label>
            <Input
              placeholder="e.g. Vercel, Neon, AWS, Cloudflare"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Environment
            </label>
            <Select
              value={environmentId}
              onChange={(e) => setEnvironmentId(e.target.value)}
              options={[
                { value: "", label: "Global / All Environments" },
                ...environments.map((env) => ({ value: env.id, label: env.name })),
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Service URL
            </label>
            <Input
              placeholder="https://api.example.com"
              value={serviceUrl}
              onChange={(e) => setServiceUrl(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Dashboard / Console URL
            </label>
            <Input
              placeholder="https://vercel.com/project"
              value={dashboardUrl}
              onChange={(e) => setDashboardUrl(e.target.value)}
            />
          </div>
        </div>

        {credentials.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Link to Provider Credential
            </label>
            <Select
              value={linkedCredentialId}
              onChange={(e) => setLinkedCredentialId(e.target.value)}
              options={[
                { value: "", label: "No credential linked" },
                ...credentials.map((cred) => ({
                  value: cred.id,
                  label: cred.accountTitle,
                })),
              ]}
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Notes & Identifier
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. AWS us-east-1 RDS instance id or Vercel team identifier"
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
            {isLoading ? "Saving..." : isEditing ? "Update Component" : "Add Component"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
