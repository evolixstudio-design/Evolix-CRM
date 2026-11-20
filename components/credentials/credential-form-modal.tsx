"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  CredentialCategory,
  VaultProvider,
  MfaStatus,
  CredentialVerificationStatus,
} from "@prisma/client";
import { credentialCreateSchema, credentialUpdateSchema } from "@/lib/validation/credential";
import { AlertTriangle, Lock } from "lucide-react";

export interface CredentialFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  initialData?: any;
  clients?: { id: string; name: string }[];
  projects?: { id: string; name: string }[];
  sites?: { id: string; name: string }[];
  isLoading?: boolean;
}

export function CredentialFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  clients = [],
  projects = [],
  sites = [],
  isLoading = false,
}: CredentialFormModalProps) {
  const isEditing = Boolean(initialData);
  const fieldId = React.useId();

  const [accountTitle, setAccountTitle] = React.useState("");
  const [providerName, setProviderName] = React.useState("");
  const [category, setCategory] = React.useState<CredentialCategory>(
    CredentialCategory.HOSTING_CLOUD
  );
  const [loginUrl, setLoginUrl] = React.useState("");
  const [loginUsernameOrEmail, setLoginUsernameOrEmail] = React.useState("");
  const [vaultProvider, setVaultProvider] = React.useState<VaultProvider>(
    VaultProvider.BITWARDEN
  );
  const [vaultItemReference, setVaultItemReference] = React.useState("");
  const [vaultItemUrl, setVaultItemUrl] = React.useState("");
  const [mfaStatus, setMfaStatus] = React.useState<MfaStatus>(MfaStatus.UNKNOWN);
  const [accountOwner, setAccountOwner] = React.useState("");
  const [isSharedAgencyAccount, setIsSharedAgencyAccount] = React.useState(false);
  const [verificationStatus, setVerificationStatus] =
    React.useState<CredentialVerificationStatus>(
      CredentialVerificationStatus.UNVERIFIED
    );
  const [rotationScheduleDays, setRotationScheduleDays] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [selectedClientIds, setSelectedClientIds] = React.useState<string[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = React.useState<string[]>([]);
  const [selectedSiteIds, setSelectedSiteIds] = React.useState<string[]>([]);
  const [securityError, setSecurityError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (initialData) {
      setAccountTitle(initialData.accountTitle || "");
      setProviderName(initialData.providerName || "");
      setCategory(initialData.category || CredentialCategory.HOSTING_CLOUD);
      setLoginUrl(initialData.loginUrl || "");
      setLoginUsernameOrEmail(initialData.loginUsernameOrEmail || "");
      setVaultProvider(initialData.vaultProvider || VaultProvider.BITWARDEN);
      setVaultItemReference(initialData.vaultItemReference || "");
      setVaultItemUrl(initialData.vaultItemUrl || "");
      setMfaStatus(initialData.mfaStatus || MfaStatus.UNKNOWN);
      setAccountOwner(initialData.accountOwner || "");
      setIsSharedAgencyAccount(Boolean(initialData.isSharedAgencyAccount));
      setVerificationStatus(
        initialData.verificationStatus || CredentialVerificationStatus.UNVERIFIED
      );
      setRotationScheduleDays(
        initialData.rotationScheduleDays ? String(initialData.rotationScheduleDays) : ""
      );
      setNotes(initialData.notes || "");
      setSelectedClientIds(
        initialData.clientLinks?.map((c: any) => c.clientId) || []
      );
      setSelectedProjectIds(
        initialData.projectLinks?.map((p: any) => p.projectId) || []
      );
      setSelectedSiteIds(
        initialData.siteLinks?.map((s: any) => s.siteId) || []
      );
    } else {
      setAccountTitle("");
      setProviderName("");
      setCategory(CredentialCategory.HOSTING_CLOUD);
      setLoginUrl("");
      setLoginUsernameOrEmail("");
      setVaultProvider(VaultProvider.BITWARDEN);
      setVaultItemReference("");
      setVaultItemUrl("");
      setMfaStatus(MfaStatus.UNKNOWN);
      setAccountOwner("");
      setIsSharedAgencyAccount(false);
      setVerificationStatus(CredentialVerificationStatus.UNVERIFIED);
      setRotationScheduleDays("");
      setNotes("");
      setSelectedClientIds([]);
      setSelectedProjectIds([]);
      setSelectedSiteIds([]);
    }
    setSecurityError(null);
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityError(null);

    const payload: any = {
      accountTitle: accountTitle.trim(),
      providerName: providerName.trim(),
      category,
      loginUrl: loginUrl.trim() || null,
      loginUsernameOrEmail: loginUsernameOrEmail.trim(),
      vaultProvider,
      vaultItemReference: vaultItemReference.trim() || null,
      vaultItemUrl: vaultItemUrl.trim() || null,
      mfaStatus,
      accountOwner: accountOwner.trim() || null,
      isSharedAgencyAccount,
      verificationStatus,
      rotationScheduleDays: rotationScheduleDays && !isNaN(Number(rotationScheduleDays)) && Number(rotationScheduleDays) > 0 ? Number(rotationScheduleDays) : null,
      notes: notes.trim() || null,
      clientIds: (selectedClientIds || []).filter(Boolean),
      projectIds: (selectedProjectIds || []).filter(Boolean),
      siteIds: (selectedSiteIds || []).filter(Boolean),
    };

    const validation = (isEditing ? credentialUpdateSchema : credentialCreateSchema).safeParse(payload);
    if (!validation.success) {
      setSecurityError(validation.error.issues[0]?.message || "Check the credential reference fields.");
      return;
    }
    await onSubmit(validation.data);
  };

  const toggleMultiSelect = (
    id: string,
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (list.includes(id)) {
      setList(list.filter((x) => x !== id));
    } else {
      setList([...list, id]);
    }
  };

  const renderLinks = (
    title: string,
    items: { id: string; name: string }[],
    selected: string[],
    setSelected: React.Dispatch<React.SetStateAction<string[]>>
  ) => items.length > 0 && (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{title}</legend>
      <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
        {items.map((item) => (
          <button key={item.id} type="button" aria-pressed={selected.includes(item.id)}
            onClick={() => toggleMultiSelect(item.id, selected, setSelected)}
            className={`min-h-9 rounded-lg border px-3 py-1.5 text-sm ${selected.includes(item.id) ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}>
            {item.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
  const usernameFreeCategory = category === CredentialCategory.COMMUNICATION_API || category === CredentialCategory.OTHER;
  const labelClass = "block text-sm font-medium mb-1.5";
  const optionLabel = (value: string) => value.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEditing ? "Edit credential reference" : "Add credential reference"}
      description="Keep account details and a link to the external vault." className="max-w-2xl">
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 max-h-[70vh]">
          <div className="flex items-start gap-3 rounded-xl border bg-muted/50 p-3.5 text-sm">
            <Lock className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Keep secrets out of account metadata</p>
              <p className="mt-1 text-muted-foreground">Save account details here. Then open credential details to store a separately encrypted password/API secret, or keep using your external vault reference. Never enter secrets in these metadata fields.</p>
            </div>
          </div>
          {securityError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" /><span>{securityError}</span>
          </div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fieldId}-title`} className={labelClass}>Credential name *</label>
              <Input id={`${fieldId}-title`} name="accountTitle" value={accountTitle} onChange={(event) => setAccountTitle(event.target.value)} placeholder="e.g. Studio hosting account" required />
            </div>
            <div>
              <label htmlFor={`${fieldId}-provider`} className={labelClass}>Service / provider *</label>
              <Input id={`${fieldId}-provider`} name="providerName" value={providerName} onChange={(event) => setProviderName(event.target.value)} placeholder="e.g. Cloudflare or 1Password" required />
            </div>
            <div>
              <label htmlFor={`${fieldId}-category`} className={labelClass}>Category *</label>
              <Select id={`${fieldId}-category`} name="category" value={category} onChange={(event) => setCategory(event.target.value as CredentialCategory)} required
                options={Object.values(CredentialCategory).map((value) => ({ value, label: value === CredentialCategory.COMMUNICATION_API ? "API / communication service" : value === CredentialCategory.OTHER ? "Other / recovery reference" : optionLabel(value) }))} />
            </div>
            <div>
              <label htmlFor={`${fieldId}-username`} className={labelClass}>Username / login email (optional)</label>
              <Input id={`${fieldId}-username`} name="loginUsernameOrEmail" value={loginUsernameOrEmail} onChange={(event) => setLoginUsernameOrEmail(event.target.value)}
                placeholder={usernameFreeCategory ? "Leave blank when not applicable" : "Account login, if applicable"} aria-describedby={`${fieldId}-username-help`} />
              <p id={`${fieldId}-username-help`} className="mt-1 text-xs text-muted-foreground">{usernameFreeCategory ? "API key and recovery references do not need a username." : "Use this for the account identity, never its secret."}</p>
            </div>
          </div>
          <fieldset className="space-y-4 rounded-xl border p-4">
            <legend className="px-1 text-sm font-semibold">External vault reference</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor={`${fieldId}-vault`} className={labelClass}>Vault provider</label>
                <Select id={`${fieldId}-vault`} name="vaultProvider" value={vaultProvider} onChange={(event) => setVaultProvider(event.target.value as VaultProvider)}
                  options={Object.values(VaultProvider).map((value) => ({ value, label: value === VaultProvider.ONEPASSWORD ? "1Password" : optionLabel(value) }))} />
              </div>
              <div>
                <label htmlFor={`${fieldId}-reference`} className={labelClass}>Vault item name / ID</label>
                <Input id={`${fieldId}-reference`} name="vaultItemReference" value={vaultItemReference} onChange={(event) => setVaultItemReference(event.target.value)} placeholder="Item reference, never a secret" />
              </div>
            </div>
            <div>
              <label htmlFor={`${fieldId}-vault-url`} className={labelClass}>Vault item link</label>
              <Input id={`${fieldId}-vault-url`} name="vaultItemUrl" value={vaultItemUrl} onChange={(event) => setVaultItemUrl(event.target.value)} placeholder="https://vault.example.invalid/item or a vault URI" />
            </div>
          </fieldset>
          {renderLinks("Related clients (optional)", clients, selectedClientIds, setSelectedClientIds)}
          {renderLinks("Related sites (optional)", sites, selectedSiteIds, setSelectedSiteIds)}
          <div>
            <label htmlFor={`${fieldId}-notes`} className={labelClass}>Notes (no secrets)</label>
            <textarea id={`${fieldId}-notes`} name="notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)}
              placeholder="Maintenance contact or access instructions; no secret values."
              className="w-full rounded-xl border bg-background px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          </div>
          <details className="rounded-xl border p-4">
            <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Advanced settings and project links</summary>
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fieldId}-login-url`} className={labelClass}>Service login URL</label>
                  <Input id={`${fieldId}-login-url`} name="loginUrl" value={loginUrl} onChange={(event) => setLoginUrl(event.target.value)} placeholder="https://service.example.invalid/login" />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-owner`} className={labelClass}>Account owner / custodian</label>
                  <Input id={`${fieldId}-owner`} name="accountOwner" value={accountOwner} onChange={(event) => setAccountOwner(event.target.value)} placeholder="Responsible team or role" />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-mfa`} className={labelClass}>MFA status</label>
                  <Select id={`${fieldId}-mfa`} name="mfaStatus" value={mfaStatus} onChange={(event) => setMfaStatus(event.target.value as MfaStatus)} options={Object.values(MfaStatus).map((value) => ({ value, label: optionLabel(value) }))} />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-verification`} className={labelClass}>Verification status</label>
                  <Select id={`${fieldId}-verification`} name="verificationStatus" value={verificationStatus} onChange={(event) => setVerificationStatus(event.target.value as CredentialVerificationStatus)} options={Object.values(CredentialVerificationStatus).map((value) => ({ value, label: optionLabel(value) }))} />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-rotation`} className={labelClass}>Rotation cycle (days)</label>
                  <Input id={`${fieldId}-rotation`} name="rotationScheduleDays" type="number" min={1} step={1} value={rotationScheduleDays} onChange={(event) => setRotationScheduleDays(event.target.value)} placeholder="Optional" />
                </div>
              </div>
              <label className="flex items-center gap-2 min-h-11 text-sm">
                <input type="checkbox" name="isSharedAgencyAccount" checked={isSharedAgencyAccount} onChange={(event) => setIsSharedAgencyAccount(event.target.checked)} className="h-4 w-4" />
                Shared agency account
              </label>
              {renderLinks("Related projects (optional)", projects, selectedProjectIds, setSelectedProjectIds)}
            </div>
          </details>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t p-4 sm:px-6 shrink-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading} className="min-h-11">Cancel</Button>
          <Button type="submit" disabled={isLoading} className="min-h-11">{isLoading ? "Saving..." : isEditing ? "Update Credential" : "Register Credential"}</Button>
        </div>
      </form>
    </Modal>
  );
}
