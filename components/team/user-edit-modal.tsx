"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TeamMemberItem } from "@/types/team";
import { UserRole } from "@/types";

export interface UserEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: TeamMemberItem | null;
  onSuccess: () => void;
}

export function UserEditModal({
  isOpen,
  onClose,
  member,
  onSuccess,
}: UserEditModalProps) {
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [accessReason,setAccessReason]=React.useState(''),[accessReviewed,setAccessReviewed]=React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState("");

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);
  const [role, setRole] = React.useState<UserRole>("INTERN");

  const isCoFounder = member?.role === "CO_FOUNDER";

  React.useEffect(() => {
    if (member) {
      setName(member.name);
      setPhone(member.phone || "");
      setDepartment(member.department || "");
      setIsActive(member.isActive);
      setRole(member.role);
    }
  }, [member]);

  if (!member) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setErrorMsg("Name is required.");
      return;
    }

    if((role!==member.role||isActive!==member.isActive)&&(!accessReviewed||accessReason.trim().length<10)){setErrorMsg('Review the access change and enter its reason before saving.');return;}
    setIsSubmitting(true);
    setErrorMsg("");

    try {
      const payload: Record<string, any> = {
        name,
        phone: phone || null,
        department: department || null,
        isActive,...((role!==member.role||isActive!==member.isActive)?{accessReason}:{}),
      };

      // Only send role if the user is not a Co-Founder
      if (!isCoFounder) {
        payload.role = role;
      }

      const res = await fetch(`/api/team/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to update user profile.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "An error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-md">
      <div className="space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-lg font-bold text-slate-900">Edit User Information</h3>
          <p className="text-xs text-slate-500">
            Update profile information for {member.name} ({member.email})
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg font-medium">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">{(role!==member.role||isActive!==member.isActive)&&<section className="space-y-2 rounded border bg-amber-50 p-3 text-sm"><strong>Access change preview</strong><p>{member.name}: {member.role} / {member.isActive?'Active':'Inactive'} → {role} / {isActive?'Active':'Inactive'}.</p><p>Module access follows the staff role. Individual email sender grants and account secret grants remain separate and are checked again on use.</p><label className="block">Decision reason<textarea required minLength={10} maxLength={2000} className="block w-full rounded border p-2" value={accessReason} onChange={event=>setAccessReason(event.target.value)}/></label><label className="flex gap-2"><input type="checkbox" required checked={accessReviewed} onChange={event=>setAccessReviewed(event.target.checked)}/>I reviewed the affected capabilities for this person.</label></section>}
          <Input
            label="Full Name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <PhoneInput
            label="Phone Number"
            placeholder="98765 43210"
            value={phone}
            onChange={(val) => setPhone(val)}
          />

          <Input
            label="Department / Responsibilities"
            placeholder="e.g. Software, Website or Digital Marketing"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          />

          {isCoFounder ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Role
                </label>
                <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex items-center space-x-2">
                    <Badge variant="default" className="bg-indigo-700 text-white font-bold">
                      CO-FOUNDER
                    </Badge>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Fixed System Role
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium">
                    (Role cannot be changed)
                  </span>
                </div>
              </div>

              <Select
                label="Account Status"
                value={isActive ? "ACTIVE" : "INACTIVE"}
                onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
                options={[
                  { label: "Active", value: "ACTIVE" },
                  { label: "Inactive", value: "INACTIVE" },
                ]}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Account Role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                options={[
                  { label: "EMPLOYEE", value: "EMPLOYEE" },
                  { label: "INTERN", value: "INTERN" },
                ]}
              />

              <Select
                label="Account Status"
                value={isActive ? "ACTIVE" : "INACTIVE"}
                onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
                options={[
                  { label: "Active", value: "ACTIVE" },
                  { label: "Inactive", value: "INACTIVE" },
                ]}
              />
            </div>
          )}

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" size="sm" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
