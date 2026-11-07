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
import { containsRawSecret } from "@/lib/validation/credential";
import { AlertTriangle, ShieldCheck, Lock } from "lucide-react";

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

    // Enforce Zero-Secret Policy
    if (
      containsRawSecret(accountTitle) ||
      containsRawSecret(providerName) ||
      containsRawSecret(loginUsernameOrEmail) ||
      containsRawSecret(notes) ||
      containsRawSecret(accountOwner)
    ) {
      setSecurityError(
        "Security Violation: Plaintext passwords or secrets are strictly forbidden. Save actual credentials in your external password vault and reference it here."
      );
      return;
    }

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

    await onSubmit(payload);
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Credential Registry Entry" : "Register Account / Credential Pointer"}
      description="Record infrastructure metadata & external vault pointers with zero plaintext password storage."
      className="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
        <div className="p-6 overflow-y-auto space-y-4 max-h-[70vh]">
          {/* Zero-Secret Guarantee Banner */}
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#fff7ed] dark:bg-orange-950/30 border border-[#fed7aa] dark:border-orange-900/40 text-stone-800 dark:text-stone-200">
            <Lock className="w-5 h-5 text-[#c2410c] dark:text-orange-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-stone-900 dark:text-stone-100">
                Zero-Plaintext Secret Architecture
              </p>
              <p className="text-stone-600 dark:text-stone-400">
                Evolix OS stores only account metadata, identity references, and links to your
                team&apos;s external vault (Bitwarden / 1Password). Do NOT type raw passwords here.
              </p>
            </div>
          </div>

          {securityError && (
            <div className="flex items-center gap-2 p-3 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{securityError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Account Title *
              </label>
              <Input
                placeholder="e.g. AWS Production Agency Root"
                value={accountTitle}
                onChange={(e) => setAccountTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Provider Name *
              </label>
              <Input
                placeholder="e.g. Amazon Web Services, Cloudflare, Neon"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Category *
              </label>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as CredentialCategory)}
                options={[
                  { value: CredentialCategory.HOSTING_CLOUD, label: "Hosting & Cloud Provider" },
                  { value: CredentialCategory.DOMAIN_DNS, label: "Domain Registrar & DNS" },
                  { value: CredentialCategory.DATABASE, label: "Database / Lakebase Cluster" },
                  { value: CredentialCategory.PAYMENT_GATEWAY, label: "Payment Gateway / Merchant" },
                  { value: CredentialCategory.COMMUNICATION_API, label: "Communication / SMS / Email API" },
                  { value: CredentialCategory.CLIENT_PORTAL, label: "Client Portal / CMS Account" },
                  { value: CredentialCategory.INTERNAL_TOOL, label: "Internal Agency Tool" },
                  { value: CredentialCategory.OTHER, label: "Other Third-Party Service" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Username / Login Email *
              </label>
              <Input
                placeholder="e.g. ops@evolix.io or admin"
                value={loginUsernameOrEmail}
                onChange={(e) => setLoginUsernameOrEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Vault Provider *
              </label>
              <Select
                value={vaultProvider}
                onChange={(e) => setVaultProvider(e.target.value as VaultProvider)}
                options={[
                  { value: VaultProvider.BITWARDEN, label: "Bitwarden / Vaultwarden" },
                  { value: VaultProvider.ONEPASSWORD, label: "1Password" },
                  { value: VaultProvider.GOOGLE_PASSWORDS, label: "Google Password Manager" },
                  { value: VaultProvider.KEEPASS, label: "KeePass" },
                  { value: VaultProvider.EXTERNAL_VAULT, label: "Custom Enterprise Vault" },
                  { value: VaultProvider.MANUAL_REFERENCE, label: "Physical / Offline Reference" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Vault Direct URL / URI
              </label>
              <Input
                placeholder="e.g. bitwarden://... or https://vault.bitwarden.com/..."
                value={vaultItemUrl}
                onChange={(e) => setVaultItemUrl(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                MFA Status
              </label>
              <Select
                value={mfaStatus}
                onChange={(e) => setMfaStatus(e.target.value as MfaStatus)}
                options={[
                  { value: MfaStatus.ENABLED_APP, label: "Enabled (TOTP Authenticator App)" },
                  { value: MfaStatus.ENABLED_HARDWARE_KEY, label: "Enabled (Hardware Security Key)" },
                  { value: MfaStatus.ENABLED_SMS, label: "Enabled (SMS Verification)" },
                  { value: MfaStatus.DISABLED, label: "Disabled (Security Risk)" },
                  { value: MfaStatus.UNKNOWN, label: "Unknown / Unchecked" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Verification Status
              </label>
              <Select
                value={verificationStatus}
                onChange={(e) =>
                  setVerificationStatus(e.target.value as CredentialVerificationStatus)
                }
                options={[
                  { value: CredentialVerificationStatus.UNVERIFIED, label: "Unverified (Default)" },
                  { value: CredentialVerificationStatus.VERIFIED, label: "Verified & Active" },
                  { value: CredentialVerificationStatus.EXPIRED, label: "Expired / Needs Rotation" },
                  { value: CredentialVerificationStatus.FAILED, label: "Auth Failed" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Rotation Cycle (Days)
              </label>
              <Input
                type="number"
                placeholder="e.g. 90"
                value={rotationScheduleDays}
                onChange={(e) => setRotationScheduleDays(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Login URL
              </label>
              <Input
                placeholder="https://console.aws.amazon.com"
                value={loginUrl}
                onChange={(e) => setLoginUrl(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Account Owner / Custodian
              </label>
              <Input
                placeholder="e.g. Saifuddin / Operations Lead"
                value={accountOwner}
                onChange={(e) => setAccountOwner(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="isSharedAgencyAccount"
              checked={isSharedAgencyAccount}
              onChange={(e) => setIsSharedAgencyAccount(e.target.checked)}
              className="rounded text-[#ea580c] focus:ring-[#ea580c]"
            />
            <label
              htmlFor="isSharedAgencyAccount"
              className="text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer"
            >
              Shared Agency Account (used across multiple clients & products)
            </label>
          </div>

          {/* Linked Clients */}
          {clients.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                Link to Clients (Optional)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-stone-50 dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800">
                {clients.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      toggleMultiSelect(c.id, selectedClientIds, setSelectedClientIds)
                    }
                    className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-colors ${
                      selectedClientIds.includes(c.id)
                        ? "bg-[#ea580c] text-white"
                        : "bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Linked Sites */}
          {sites.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                Link to Sites / Products (Optional)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-stone-50 dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800">
                {sites.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      toggleMultiSelect(s.id, selectedSiteIds, setSelectedSiteIds)
                    }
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
              Operational Notes (Non-Secret)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Master billing managed on card ending in 4022. Linked to production AWS cluster."
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#ea580c]"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-4 sm:p-6 border-t border-[#ede8df] dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50 shrink-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-gradient-to-r from-[#ea580c] to-[#c2410c] hover:from-[#c2410c] hover:to-[#9a3412] text-white"
            disabled={isLoading}
          >
            {isLoading ? "Saving..." : isEditing ? "Update Credential" : "Register Credential"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
