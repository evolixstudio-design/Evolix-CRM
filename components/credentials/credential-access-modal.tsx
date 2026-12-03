"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Shield, UserMinus, UserPlus, AlertCircle } from "lucide-react";

export interface CredentialAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  credential: any;
  teamMembers: { id: string; name: string; email: string; role: string }[];
  onGrantAccess: (credentialId: string, grant: { userId: string; role: string; notes?: string;expiresAt?:string|null }) => Promise<void>;
  onRevokeAccess: (credentialId: string, userId: string) => Promise<void>;
  isLoading?: boolean;
}

export function CredentialAccessModal({
  isOpen,
  onClose,
  credential,
  teamMembers,
  onGrantAccess,
  onRevokeAccess,
  isLoading = false,
}: CredentialAccessModalProps) {
  const [selectedUserId, setSelectedUserId] = React.useState("");
  const [role, setRole] = React.useState("VIEWER");
  const [notes, setNotes] = React.useState("");
  const [expiresAt,setExpiresAt]=React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  // Filter out interns (strict RBAC rule: Interns cannot access credentials)
  const eligibleMembers = React.useMemo(() => {
    return teamMembers.filter((m) => m.role === "EMPLOYEE");
  }, [teamMembers]);

  const existingGrants = credential?.authorizedUsers || [];

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();const form=e.currentTarget;
    if (!selectedUserId) {
      setError("Please select a team member");
      return;
    }

    try {
      setError(null);
      const target=eligibleMembers.find(member=>member.id===selectedUserId);
      if(!window.confirm(`Account: ${credential.accountTitle}\nPerson: ${target?.name}\nAccess: ${role==='OPERATOR'?'Reveal/copy after password verification':'Metadata only; no secret reveal'}\nExpiry: ${expiresAt||'No expiry'}\nProject links do not grant access.`))return;
      await onGrantAccess(credential.id, {
        userId: selectedUserId,
        role,
        notes: notes.trim() || undefined,
        expiresAt:expiresAt?new Date(expiresAt).toISOString():null,
      });
      form.dispatchEvent(new Event('evolix:form-saved',{bubbles:true}));setSelectedUserId('');
      setNotes("");
    } catch (err: any) {
      setError(err?.message || "Failed to grant access");
    }
  };

  const handleRevoke = async (userId: string) => {
    try {
      setError(null);
      await onRevokeAccess(credential.id, userId);
    } catch (err: any) {
      setError(err?.message || "Failed to revoke access");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Credential Authorization"
      description={`Control explicit employee access grants for "${credential?.accountTitle || "credential"}".`}
      className="max-w-xl"
    >
      <div className="p-6 space-y-6">
        <label className="block text-sm">New grant expires (your local time; blank means no expiry)<input type="datetime-local" className="block w-full rounded border p-2" value={expiresAt} onChange={e=>setExpiresAt(e.target.value)}/></label>
        {error && (
          <div className="flex items-center gap-2 p-3 text-xs text-rose-700 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Existing Grants List */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            Currently Authorized Users ({existingGrants.length})
          </h4>
          {existingGrants.length === 0 ? (
            <p className="text-xs text-stone-500 italic p-3 bg-stone-50 dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800">
              No employees have been explicitly granted access yet. Only Co-Founders can view this credential.
            </p>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              {existingGrants.map((grant: any) => (
                <div
                  key={grant.id || grant.userId}
                  className="flex items-center justify-between p-3 bg-white dark:bg-stone-900 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-orange-100 text-[#ea580c] flex items-center justify-center font-bold">
                      {grant.user?.name?.charAt(0) || "U"}
                    </div>
                    <div>
                      <p className="font-semibold text-stone-900 dark:text-stone-100">
                        {grant.user?.name || "Authorized User"}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {grant.user?.email} • {grant.role}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleRevoke(grant.userId)}
                    disabled={isLoading}
                    className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 h-7 text-xs px-2"
                  >
                    <UserMinus className="w-3.5 h-3.5 mr-1" />
                    Revoke
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Grant New Access Form */}
        <form onSubmit={handleGrant} className="p-4 bg-[#fff7ed]/50 dark:bg-stone-900 rounded-2xl border border-[#fed7aa] dark:border-stone-800 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-stone-100">
            <UserPlus className="w-4 h-4 text-[#ea580c]" />
            <span>Grant Access to an Employee</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Select Team Member *
              </label>
              <Select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                options={[
                  { value: "", label: "Choose an employee..." },
                  ...eligibleMembers.map((m) => ({
                    value: m.id,
                    label: `${m.name} (${m.role})`,
                  })),
                ]}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Access Level
              </label>
              <Select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                options={[
                  { value: "VIEWER", label: "Viewer (Read Vault Metadata)" },
                  { value: "OPERATOR", label: "Operator (Reveal / Copy with password verification)" },
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Purpose / Assignment Reason
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Assigned to manage AWS staging infrastructure"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
            />
          </div>

          <Button
            type="submit"
            size="sm"
            disabled={isLoading || !selectedUserId}
            className="w-full bg-[#ea580c] hover:bg-[#c2410c] text-white"
          >
            {isLoading ? "Granting..." : "Authorize Employee"}
          </Button>
        </form>
      </div>

      <div className="flex justify-end p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
