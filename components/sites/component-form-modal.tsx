"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { LookupSelect } from "@/components/ui/lookup-select";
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
  const [saveError,setSaveError]=React.useState(""),[saving,setSaving]=React.useState(false);
  React.useEffect(()=>{if(!isOpen)setSaveError("")},[isOpen]);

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
  const [contextFields,setContextFields]=React.useState<Record<string,string>>({});

  React.useEffect(() => {
    setContextFields(Object.fromEntries(['workspaceName','accountOwner','billingOwner','renewalDate','backupLocation','handoverResponsibility','serviceIdentifier','branchName','responsibleOwnerId'].map(key=>[key,key==='renewalDate'?(initialData?.[key]?.slice(0,10)||''):(initialData?.[key]||'')])));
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
      ...contextFields,
      renewalDate:contextFields.renewalDate?new Date(contextFields.renewalDate+'T00:00:00Z').toISOString():null,
      responsibleOwnerId:contextFields.responsibleOwnerId||null,
      serviceUrl: serviceUrl.trim() || null,
      dashboardUrl: dashboardUrl.trim() || null,
      repositoryUrl: repositoryUrl.trim() || null,
      linkedCredentialId: linkedCredentialId || null,
      notes: notes.trim() || null,
      verificationStatus: SiteVerificationStatus.UNVERIFIED,
    };

    setSaveError("");setSaving(true);
    try {await onSubmit(payload);} catch(error) {setSaveError(error instanceof Error?error.message:"The save was not confirmed. Your input is retained; retry this form.")} finally {setSaving(false)}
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
        {saveError&&<p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{saveError} Your input is retained. Review the fields and retry Save.</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Component Name *
            </label>
            <Input
              placeholder="e.g. Next.js Frontend"
              aria-label="Component Name *"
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
              aria-label="Component Type *"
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
              aria-label="Provider *"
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
              aria-label="Environment"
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
              aria-label="Service URL"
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
              aria-label="Dashboard / Console URL"
              value={dashboardUrl}
              onChange={(e) => setDashboardUrl(e.target.value)}
            />
          </div>
        </div>

        <LookupSelect kind="accounts" label="Provider account" value={linkedCredentialId} initialLabel={initialData?.linkedCredential?.accountTitle} onChange={setLinkedCredentialId} />
        <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Account ownership, renewal payer and handover</summary><p className="text-xs text-stone-600">Account metadata identifies who owns the service. Secret access requires a separate explicit grant.</p>
        <div className="grid gap-3 sm:grid-cols-2">{[['workspaceName','Workspace / organisation'],['accountOwner','Account owner'],['billingOwner','Renewal paid by'],['serviceIdentifier','Service identifier'],['renewalDate','Renewal date'],['backupLocation','Backup location'],['handoverResponsibility','Handover responsibility']].map(([key,label])=><label key={key} className="block text-xs font-medium">{label}<Input type={key==='renewalDate'?'date':'text'} value={contextFields[key]||''} onChange={e=>setContextFields(f=>({...f,[key]:e.target.value}))} maxLength={key==='backupLocation'?2000:500}/></label>)}</div>
        </details>
        <LookupSelect kind="team" label="Technical owner" value={contextFields.responsibleOwnerId||''} onChange={id=>setContextFields(f=>({...f,responsibleOwnerId:id}))}/>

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
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading||saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white"
            disabled={isLoading||saving}
          >
            {isLoading ? "Saving..." : isEditing ? "Update Component" : "Add Component"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
