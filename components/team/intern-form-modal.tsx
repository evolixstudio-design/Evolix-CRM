"use client";

import * as React from "react";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

export interface UserCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  isLoading?: boolean;
  fieldErrors?: Record<string, string[]>;
}

export function UserCreateModal({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
  fieldErrors = {},
}: UserCreateModalProps) {
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [role, setRole] = React.useState<"EMPLOYEE" | "INTERN">("EMPLOYEE");
  const [password, setPassword] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);

  React.useEffect(() => {
    if (!isOpen) {
      setName("");
      setEmail("");
      setPhone("");
      setDepartment("");
      setRole("EMPLOYEE");
      setPassword("");
      setIsActive(true);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      name: name.trim(),
      email: email.trim(),
      phone: phone || null,
      department: department || null,
      password,
      role,
      isActive,
    });
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Add New Team Member / Employee"
      description="Create a new employee or intern user account with operational access."
    >
      <form onSubmit={handleSubmit} className="space-y-4 pb-6">
        <Input
          label="Full Name *"
          placeholder="e.g. David Miller"
          value={name}
          error={fieldErrors.name?.join(" ")}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <Input
          label="Email Address *"
          type="email"
          placeholder="david@evolix.io"
          value={email}
          error={fieldErrors.email?.join(" ")}
          onChange={(e) => setEmail(e.target.value)}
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
          placeholder="e.g. Software, Website, Design or Marketing"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
        />

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Account Role *"
            value={role}
            onChange={(e) => setRole(e.target.value as "EMPLOYEE" | "INTERN")}
            options={[
              { label: "EMPLOYEE (Staff)", value: "EMPLOYEE" },
              { label: "INTERN (Trainee)", value: "INTERN" },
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

        <Input
          label="Initial Password *"
          type="password"
          placeholder="Enter a unique password or passphrase"
          autoComplete="new-password"
          minLength={15}
          maxLength={72}
          value={password}
          error={fieldErrors.password?.join(" ")}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <p className="text-xs text-slate-500">Enter at least 15 characters, up to 72 UTF-8 bytes. No default password is supplied.</p>

        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 border border-slate-100">
          <p className="font-semibold text-slate-800">Review initial access</p><p>{name||"New person"} · {role} · {isActive?"Active account":"Inactive account"}. Department / responsibility: {department||"Not recorded"}.</p><p>No manager or mentor is assigned by this form. Saving creates the account; it does not send an invitation. Credential secret grants remain separate.</p>
          <p className="mt-0.5">
            {role === "EMPLOYEE" ? (
              <>
                <strong>Employee</strong>: Full access to assigned projects, tasks, clients, attendance logs, and operational reports. Financial modules and team administration remain restricted to Co-Founders.
              </>
            ) : (
              <>
                <strong>Intern</strong>: Access to assigned tasks, projects, clients, and attendance. Financial pages and team management are restricted.
              </>
            )}
          </p>
        </div>

        <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={isLoading} className="bg-teal-600 hover:bg-teal-700 text-white">
            {isLoading ? "Creating..." : `Create ${role === "EMPLOYEE" ? "Employee" : "Intern"} Account`}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}

export const InternFormModal = UserCreateModal;
export type InternFormModalProps = UserCreateModalProps;
