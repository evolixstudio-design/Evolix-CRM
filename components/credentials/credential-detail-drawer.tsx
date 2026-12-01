"use client";
import {CredentialAccessHistory} from './credential-access-history';

import * as React from "react";
import { CredentialSecretPanel } from "./credential-secret-panel";
import { Drawer } from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ExternalLink,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  Users,
  Building2,
  FolderKanban,
  Globe,
  Clock,
  User,
  KeyRound,
} from "lucide-react";

export interface CredentialDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  credential: any;
  onEdit?: (credential: any) => void;
  onManageAccess?: (credential: any) => void;
  isCoFounder?: boolean;
}

export function CredentialDetailDrawer({
  isOpen,
  onClose,
  credential,
  onEdit,
  onManageAccess,
  isCoFounder = true,
}: CredentialDetailDrawerProps) {
  const [copied, setCopied] = React.useState(false);

  if (!credential) return null;

  const handleCopyUsername = () => {
    if (credential.loginUsernameOrEmail) {
      navigator.clipboard.writeText(credential.loginUsernameOrEmail);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={credential.accountTitle}
      description={`${credential.providerName} • ${credential.category}`}
      className="max-w-xl"
    >
      <div className="p-6 space-y-6 overflow-y-auto">
        {/* Security Zero-Secret Guarantee Banner */}
        <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-100 text-xs">
          <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <p className="font-bold">Zero-Plaintext Secret Storage</p>
            <p className="text-emerald-700 dark:text-emerald-300">
              Secret values use separate encrypted storage with password verification, or your existing external vault. Metadata fields never carry stored secret material.
            </p>
          </div>
        </div>

        <CredentialSecretPanel key={credential.id} credentialId={credential.id} isOpen={isOpen} isCoFounder={isCoFounder} isArchived={Boolean(credential.isArchived)} />

        {/* Core Credentials Bento */}
        <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs">
          <div>
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
              Login Identity / Email
            </span>
            <div className="flex items-center gap-1.5 mt-1 font-mono font-medium text-stone-900 dark:text-stone-100">
              <span className="truncate">{credential.loginUsernameOrEmail || "Not applicable"}</span>
              {credential.loginUsernameOrEmail && <button
                type="button"
                onClick={handleCopyUsername}
                className="p-1 hover:bg-stone-200 dark:hover:bg-stone-800 rounded transition-colors"
                title="Copy username"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-stone-500" />}
              </button>}
            </div>
          </div>

          <div>
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
              External Vault
            </span>
            <div className="mt-1 flex items-center gap-1.5 font-medium text-stone-900 dark:text-stone-100">
              <KeyRound className="w-3.5 h-3.5 text-[#ea580c]" />
              <span>{credential.vaultProvider}</span>
            </div>
          </div>

          <div>
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
              MFA Protection
            </span>
            <div className="mt-1">
              <Badge
                variant={
                  credential.mfaStatus?.startsWith("ENABLED")
                    ? "success"
                    : credential.mfaStatus === "DISABLED"
                    ? "destructive"
                    : "secondary"
                }
              >
                {credential.mfaStatus}
              </Badge>
            </div>
          </div>

          <div>
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
              Verification Status
            </span>
            <div className="mt-1">
              <Badge
                variant={
                  credential.verificationStatus === "VERIFIED"
                    ? "success"
                    : credential.verificationStatus === "EXPIRED"
                    ? "destructive"
                    : "warning"
                }
              >
                {credential.verificationStatus}
              </Badge>
            </div>
          </div>
        </div>

        {/* Vault Link Action */}
        {credential.vaultItemUrl && (
          <div className="p-4 rounded-2xl bg-[#fff7ed] dark:bg-orange-950/20 border border-[#fed7aa] dark:border-orange-900/40 flex items-center justify-between">
            <div className="text-xs">
              <p className="font-bold text-stone-900 dark:text-stone-100">Password Vault Pointer</p>
              <p className="text-stone-600 dark:text-stone-400 text-[11px] font-mono truncate max-w-xs">
                {credential.vaultItemUrl}
              </p>
            </div>
            <a
              href={credential.vaultItemUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <span>Open in Vault</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* Login URL */}
        {credential.loginUrl && (
          <div className="text-xs space-y-1">
            <span className="font-semibold text-stone-500 uppercase tracking-wider text-[11px]">
              Service Login URL
            </span>
            <div>
              <a
                href={credential.loginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#ea580c] hover:underline inline-flex items-center gap-1"
              >
                <span>{credential.loginUrl}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {/* Linked Clients */}
        {credential.clientLinks && credential.clientLinks.length > 0 && (
          <div className="text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-stone-700 dark:text-stone-300">
              <Building2 className="w-4 h-4 text-stone-400" />
              <span>Linked Clients ({credential.clientLinks.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {credential.clientLinks.map((cl: any) => (
                <span
                  key={cl.clientId}
                  className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs font-medium"
                >
                  {cl.client?.name || "Client"}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Linked Projects */}
        {credential.projectLinks && credential.projectLinks.length > 0 && (
          <div className="text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-stone-700 dark:text-stone-300">
              <FolderKanban className="w-4 h-4 text-stone-400" />
              <span>Linked Projects ({credential.projectLinks.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {credential.projectLinks.map((pl: any) => (
                <span
                  key={pl.projectId}
                  className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs font-medium"
                >
                  {pl.project?.name || "Project"}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Linked Sites */}
        {credential.siteLinks && credential.siteLinks.length > 0 && (
          <div className="text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-stone-700 dark:text-stone-300">
              <Globe className="w-4 h-4 text-stone-400" />
              <span>Linked Sites & Infrastructure ({credential.siteLinks.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {credential.siteLinks.map((sl: any) => (
                <span
                  key={sl.siteId}
                  className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs font-medium"
                >
                  {sl.site?.name || "Site"}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Authorized Team Members */}
        <div className="text-xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-stone-700 dark:text-stone-300">
              <Users className="w-4 h-4 text-stone-400" />
              <span>Authorized Team Members ({credential.authorizedUsers?.length || 0})</span>
            </div>
            {isCoFounder && onManageAccess && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onManageAccess(credential)}
                className="h-6 text-[11px] px-2"
              >
                Manage Access
              </Button>
            )}
          </div>
          {credential.authorizedUsers?.length > 0 ? (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              {credential.authorizedUsers.map((m: any) => (
                <div key={m.userId} className="p-2.5 bg-white dark:bg-stone-900 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-stone-900 dark:text-stone-100">{m.user?.name}</p>
                    <p className="text-[11px] text-stone-500">{m.user?.email} • {m.role}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-stone-500 italic">Restricted to Co-Founders only.</p>
          )}
        </div>

        {/* Operational Notes */}
        {credential.notes && (
          <div className="text-xs space-y-1">
            <span className="font-semibold text-stone-500 uppercase tracking-wider text-[11px]">
              Operational Notes
            </span>
            <p className="p-3 bg-stone-50 dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200 whitespace-pre-wrap">
              {credential.notes}
            </p>
          </div>
        )}

        <CredentialAccessHistory id={credential.id}/>
        {/* Metadata footer */}
        <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between text-[11px] text-stone-400">
          <div className="flex items-center gap-1">
            <User className="w-3.5 h-3.5" />
            <span>Registered by {credential.createdBy?.name || "System"}</span>
          </div>
          <div className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Updated {new Date(credential.updatedAt).toLocaleDateString()}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50">
        {isCoFounder && onEdit && (
          <Button
            onClick={() => onEdit(credential)}
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs h-8"
          >
            Edit Credential
          </Button>
        )}
        <Button variant="outline" onClick={onClose} className="text-xs h-8">
          Close
        </Button>
      </div>
    </Drawer>
  );
}
