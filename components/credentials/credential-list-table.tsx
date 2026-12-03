"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  ExternalLink,
  KeyRound,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  Search,
  Users,
  Eye,
  Edit2,
  Trash2,
  Shield,
  Plus,
} from "lucide-react";
import {
  CredentialCategory,
  VaultProvider,
  CredentialVerificationStatus,
} from "@prisma/client";

export interface CredentialListTableProps {
  credentials: any[];
  totalCount: number;
  isLoading: boolean;
  onSearch: (term: string) => void;
  onCategoryFilter: (category?: string) => void;
  onVaultFilter: (vault?: string) => void;
  onStatusFilter: (status?: string) => void;
  onViewDetails: (credential: any) => void;
  onEdit: (credential: any) => void;
  onManageAccess: (credential: any) => void;
  onArchive: (id: string) => void;
  onAddNew: () => void;
  isCoFounder: boolean;
}

export function CredentialListTable({
  credentials,
  totalCount,
  isLoading,
  onSearch,
  onCategoryFilter,
  onVaultFilter,
  onStatusFilter,
  onViewDetails,
  onEdit,
  onManageAccess,
  onArchive,
  onAddNew,
  isCoFounder,
}: CredentialListTableProps) {
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [searchTerm, setSearchTerm] = React.useState("");

  const handleCopy = (id: string, text: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchTerm(val);
    onSearch(val);
  };

  return (
    <div className="space-y-4">
      {/* Search and Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-3xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 shadow-bento">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              placeholder="Search by title, provider, username or notes..."
              value={searchTerm}
              onChange={handleSearchChange}
              className="pl-9 text-xs h-10 rounded-2xl bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            placeholder="All Categories"
            onChange={(e) => onCategoryFilter(e.target.value || undefined)}
            className="text-xs h-10 w-36"
            options={[
              { value: "", label: "All Categories" },
              { value: CredentialCategory.HOSTING_CLOUD, label: "Hosting / Cloud" },
              { value: CredentialCategory.DOMAIN_DNS, label: "Domain / DNS" },
              { value: CredentialCategory.DATABASE, label: "Database" },
              { value: CredentialCategory.PAYMENT_GATEWAY, label: "Payment Gateway" },
              { value: CredentialCategory.COMMUNICATION_API, label: "Communication API" },
              { value: CredentialCategory.CLIENT_PORTAL, label: "Client Portal" },
              { value: CredentialCategory.INTERNAL_TOOL, label: "Internal Tool" },
            ]}
          />

          <Select
            placeholder="All Vaults"
            onChange={(e) => onVaultFilter(e.target.value || undefined)}
            className="text-xs h-10 w-32"
            options={[
              { value: "", label: "All Vaults" },
              { value: VaultProvider.BITWARDEN, label: "Bitwarden" },
              { value: VaultProvider.ONEPASSWORD, label: "1Password" },
              { value: VaultProvider.GOOGLE_PASSWORDS, label: "Google" },
              { value: VaultProvider.KEEPASS, label: "KeePass" },
            ]}
          />

          <Select
            placeholder="All Statuses"
            onChange={(e) => onStatusFilter(e.target.value || undefined)}
            className="text-xs h-10 w-32"
            options={[
              { value: "", label: "All Statuses" },
              { value: CredentialVerificationStatus.UNVERIFIED, label: "Unverified" },
              { value: CredentialVerificationStatus.VERIFIED, label: "Verified" },
              { value: CredentialVerificationStatus.EXPIRED, label: "Expired" },
              { value: CredentialVerificationStatus.FAILED, label: "Failed" },
            ]}
          />

          {isCoFounder && (
            <Button
              onClick={onAddNew}
              className="bg-gradient-to-r from-[#ea580c] to-[#c2410c] hover:from-[#c2410c] hover:to-[#9a3412] text-white text-xs h-10 rounded-2xl px-4 shadow-orange-glow/30"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>Register Account</span>
            </Button>
          )}
        </div>
      </div>

      {/* Zero Secret Architecture Notice */}
      <div className="flex items-center justify-between px-4 py-2 text-[11px] rounded-xl bg-[#fff7ed]/60 dark:bg-stone-900 border border-[#fed7aa]/50 dark:border-stone-800 text-stone-600 dark:text-stone-400">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#ea580c]" />
          <span>
            Passwords and tokens are stored separately with encryption. Project links do not grant secret access.
          </span>
        </div>
        <span className="font-semibold text-stone-700 dark:text-stone-300">
          Showing {credentials.length} of {totalCount} records
        </span>
      </div>

      {/* Data Table */}
      <div className="rounded-3xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 shadow-bento overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-stone-400">Loading credentials registry...</div>
        ) : credentials.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <KeyRound className="w-10 h-10 mx-auto text-stone-300 dark:text-stone-700" />
            <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
              No credential records found
            </p>
            <p className="text-xs text-stone-400 max-w-sm mx-auto">
              Register third-party accounts, cloud providers, and databases to track metadata and vault pointers safely.
            </p>
            {isCoFounder && (
              <Button
                onClick={onAddNew}
                size="sm"
                className="bg-[#ea580c] text-white text-xs rounded-xl"
              >
                Register First Account
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#ede8df] dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50 text-stone-500 text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">Account & Provider</th>
                  <th className="py-3 px-4">Login Identity</th>
                  <th className="py-3 px-4">External Vault</th>
                  <th className="py-3 px-4">MFA Protection</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Linked Context</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                {credentials.map((cred) => (
                  <tr
                    key={cred.id}
                    onClick={() => onViewDetails(cred)}
                    className="hover:bg-stone-50/80 dark:hover:bg-stone-900/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-stone-900 dark:text-stone-100">
                            {cred.accountTitle}<span className="block text-xs font-normal text-stone-600">{cred.effectiveAccess?.label||'Review effective access'}{cred.effectiveAccess?.expiresAt&&' · Expires '+new Date(cred.effectiveAccess.expiresAt).toLocaleDateString()}</span>
                          </span>
                          {cred.isSharedAgencyAccount && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-orange-100 dark:bg-orange-950 text-[#c2410c] dark:text-orange-400">
                              SHARED
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-stone-500 text-[11px]">
                          <span>{cred.providerName}</span>
                          <span>•</span>
                          <span className="capitalize">{cred.category.replace(/_/g, " ").toLowerCase()}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate max-w-[160px] text-stone-800 dark:text-stone-200">
                          {cred.loginUsernameOrEmail || "Not applicable"}
                        </span>
                        {cred.loginUsernameOrEmail && <button
                          type="button"
                          onClick={(e) => handleCopy(cred.id, cred.loginUsernameOrEmail, e)}
                          className="p-1 hover:bg-stone-200 dark:hover:bg-stone-800 rounded transition-colors text-stone-400 hover:text-stone-700"
                          title="Copy login identity"
                        >
                          {copiedId === cred.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {cred.vaultItemUrl ? (
                        <a
                          href={cred.vaultItemUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/50 text-[#c2410c] dark:text-orange-300 text-[11px] font-semibold hover:bg-orange-100 transition-colors"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>{cred.vaultProvider}</span>
                          <ExternalLink className="w-2.5 h-2.5 ml-0.5" />
                        </a>
                      ) : (
                        <span className="text-stone-400 text-[11px] flex items-center gap-1">
                          <KeyRound className="w-3 h-3" />
                          {cred.vaultProvider}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <Badge
                        variant={
                          cred.mfaStatus?.startsWith("ENABLED")
                            ? "success"
                            : cred.mfaStatus === "DISABLED"
                            ? "destructive"
                            : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {cred.mfaStatus?.replace(/_/g, " ")}
                      </Badge>
                    </td>

                    <td className="py-3.5 px-4">
                      <Badge
                        variant={
                          cred.verificationStatus === "VERIFIED"
                            ? "success"
                            : cred.verificationStatus === "EXPIRED"
                            ? "destructive"
                            : "warning"
                        }
                        className="text-[10px]"
                      >
                        {cred.verificationStatus}
                      </Badge>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1 max-w-[180px]">
                        {cred.clientLinks?.slice(0, 1).map((cl: any) => (
                          <span
                            key={cl.clientId}
                            className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-[10px]"
                          >
                            {cl.client?.name}
                          </span>
                        ))}
                        {cred.siteLinks?.slice(0, 1).map((sl: any) => (
                          <span
                            key={sl.siteId}
                            className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-[10px]"
                          >
                            {sl.site?.name}
                          </span>
                        ))}
                        {((cred.clientLinks?.length || 0) + (cred.siteLinks?.length || 0) > 2) && (
                          <span className="text-[10px] text-stone-400">
                            +{((cred.clientLinks?.length || 0) + (cred.siteLinks?.length || 0)) - 2} more
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onViewDetails(cred)}
                          className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-900"
                          title="View Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {isCoFounder && (
                          <>
                            <button
                              type="button"
                              onClick={() => onManageAccess(cred)}
                              className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-[#ea580c]"
                              title="Manage Employee Access"
                            >
                              <Users className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEdit(cred)}
                              className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-[#ea580c]"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onArchive(cred.id)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 text-stone-500 hover:text-rose-600"
                              title="Archive"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
