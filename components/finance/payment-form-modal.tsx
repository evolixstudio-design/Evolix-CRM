"use client";

import * as React from "react";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { PaymentItem } from "@/types/finance";
import { PaymentMethod, PaymentStatus } from "@prisma/client";

export interface PaymentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  payment?: PaymentItem | null;
  clients: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  isLoading?: boolean;
}

export function PaymentFormModal({
  isOpen,
  onClose,
  onSubmit,
  payment,
  clients,
  projects,
  isLoading = false,
}: PaymentFormModalProps) {
  const isEditing = Boolean(payment);
  const submission=React.useRef<{identity:string;key:string}|null>(null);
  React.useEffect(()=>{if(!isOpen)submission.current=null},[isOpen]);

  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [invoiceId, setInvoiceId] = React.useState("");
  const [invoices, setInvoices] = React.useState<{ id: string; invoiceNumber: string; projectId: string | null }[]>([]);
  const [invoiceError, setInvoiceError] = React.useState<string | null>(null);
  const [amount, setAmount] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState("");
  const [method, setMethod] = React.useState<PaymentMethod>(PaymentMethod.BANK_TRANSFER);
  const [status, setStatus] = React.useState<PaymentStatus>(PaymentStatus.PAID);
  const [reference, setReference] = React.useState("");
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (payment) {
      setClientId(payment.clientId || "");
      setProjectId(payment.projectId || "");
      setInvoiceId(payment.invoiceId || "");
      setAmount(payment.amount !== undefined ? String(payment.amount) : "");
      setPaymentDate(payment.paymentDate ? payment.paymentDate.split("T")[0] : "");
      setMethod(payment.method || PaymentMethod.BANK_TRANSFER);
      setStatus(payment.status || PaymentStatus.PAID);
      setReference(payment.reference || "");
      setNotes(payment.notes || "");
    } else {
      setClientId(clients[0]?.id || "");
      setProjectId("");
      setInvoiceId("");
      setAmount("");
      setPaymentDate(new Date().toISOString().split("T")[0]);
      setMethod(PaymentMethod.BANK_TRANSFER);
      setStatus(PaymentStatus.PAID);
      setReference("");
      setNotes("");
    }
  }, [payment, isOpen, clients]);

  React.useEffect(() => {
    if (!isOpen || !clientId) { setInvoices([]); return; }
    const controller = new AbortController();
    setInvoiceError(null);
    fetch(`/api/invoices?clientId=${encodeURIComponent(clientId)}&limit=500`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error("Could not load invoices.");
        setInvoices(result.data.invoices || []);
      })
      .catch((error) => { if (error.name !== "AbortError") { setInvoices([]); setInvoiceError("Could not load client invoices. Reopen the form to retry."); } });
    return () => controller.abort();
  }, [clientId, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      clientId,
      projectId: projectId || null,
      invoiceId: invoiceId || null,
      phaseId: payment?.phaseId || null,
      amount: parseFloat(amount),
      paymentDate: new Date(paymentDate).toISOString(),
      method,
      status,
      reference: reference || null,
      notes: notes || null,
    };
    const identity=JSON.stringify(payload);if(submission.current?.identity!==identity)submission.current={identity,key:crypto.randomUUID()};
    await onSubmit({...payload,...(!isEditing?{requestKey:submission.current.key}:{})});
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Payment Record" : "Record New Payment"}
      description={
        isEditing
          ? "Update payment status, reference code, or date."
          : "Record a client payment transaction into the revenue ledger."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 pb-6">
        <Select
          label="Client Account *"
          value={clientId}
          onChange={(e) => { setClientId(e.target.value); setProjectId(""); setInvoiceId(""); }}
          options={clients.map((c) => ({ label: c.name, value: c.id }))}
          required
        />

        <Select
          label="Associated Project"
          value={projectId}
          onChange={(e) => { setProjectId(e.target.value); setInvoiceId(""); }}
          placeholder="No specific project"
          options={projects.map((p) => ({ label: p.name, value: p.id }))}
        />

        <Select
          label="Invoice (optional)"
          value={invoiceId}
          onChange={(event) => {
            setInvoiceId(event.target.value);
            const selected = invoices.find((invoice) => invoice.id === event.target.value);
            if (selected?.projectId) setProjectId(selected.projectId);
          }}
          options={[
            { label: "No invoice linked", value: "" },
            ...(invoiceId && !invoices.some((invoice) => invoice.id === invoiceId) ? [{ label: "Current linked invoice", value: invoiceId }] : []),
            ...invoices.filter((invoice) => !projectId || !invoice.projectId || invoice.projectId === projectId).map((invoice) => ({ label: invoice.invoiceNumber, value: invoice.id })),
          ]}
          error={invoiceError || undefined}
        />
        <p className="text-xs text-slate-600">Received payments update the linked invoice balance automatically. Existing discrepancies require reconciliation.</p>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Amount (INR ₹) *"
            type="number"
            min="0.01"
            step="0.01"
            placeholder="5000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />

          <Input
            label="Payment Date *"
            type="date"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Payment Method *"
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            options={[
              { label: "Bank Transfer", value: PaymentMethod.BANK_TRANSFER },
              { label: "UPI", value: PaymentMethod.UPI },
              { label: "Cash", value: PaymentMethod.CASH },
              { label: "Card", value: PaymentMethod.CARD },
              { label: "Other", value: PaymentMethod.OTHER },
            ]}
          />

          <Select
            label="Status *"
            value={status}
            onChange={(e) => setStatus(e.target.value as PaymentStatus)}
            options={[
              { label: "Paid", value: PaymentStatus.PAID },
              { label: "Pending", value: PaymentStatus.PENDING },
              { label: "Failed", value: PaymentStatus.FAILED },
              { label: "Refunded", value: PaymentStatus.REFUNDED },
            ]}
          />
        </div>

        <Input
          label="Payment Reference / Transaction ID"
          placeholder="e.g. TXN-98402 / INV-004"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700">Notes & Context</label>
          <textarea
            rows={2}
            className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            placeholder="Milestone invoice notes or bank transfer memo..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={isLoading}>
            {isLoading ? "Saving..." : isEditing ? "Update Payment" : "Record Payment"}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
