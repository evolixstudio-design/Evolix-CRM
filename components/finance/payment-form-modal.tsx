"use client";

import {ReceiptReview} from './receipt-review';
import * as React from "react";
import {LookupSelect} from "@/components/ui/lookup-select";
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
  isLoading?: boolean;
}

export function PaymentFormModal({
  isOpen,
  onClose,
  onSubmit,
  payment,
  isLoading = false,
}: PaymentFormModalProps) {
  const [receiptBlocked,setReceiptBlocked]=React.useState(true);
  const isEditing = Boolean(payment);
  const submission=React.useRef<{identity:string;key:string}|null>(null);
  React.useEffect(()=>{if(!isOpen)submission.current=null},[isOpen]);

  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [invoiceId, setInvoiceId] = React.useState("");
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
      setPaymentDate(payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}) : "");
      setMethod(payment.method || PaymentMethod.BANK_TRANSFER);
      setStatus(payment.status || PaymentStatus.PAID);
      setReference(payment.reference || "");
      setNotes(payment.notes || "");
    } else {
      setClientId("");
      setProjectId("");
      setInvoiceId("");
      setAmount("");
      setPaymentDate(new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));
      setMethod(PaymentMethod.BANK_TRANSFER);
      setStatus(PaymentStatus.PAID);
      setReference("");
      setNotes("");
    }
  }, [payment, isOpen]);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if(receiptBlocked)return;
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
        <LookupSelect kind="clients" label="Client account" optional={false} value={clientId} initialLabel={payment?.client.name} onChange={id=>{setClientId(id);setProjectId('');setInvoiceId('')}}/>
        <LookupSelect kind="projects" label="Associated project" clientId={clientId||undefined} value={projectId} initialLabel={payment?.project?.name} onChange={(id,item)=>{setProjectId(id);if(item?.clientId)setClientId(item.clientId);setInvoiceId('')}}/>
        {clientId?<LookupSelect kind="invoices" label="Invoice (optional)" clientId={clientId} projectId={projectId||undefined} value={invoiceId} onChange={(id,item)=>{setInvoiceId(id);if(item?.projectId)setProjectId(item.projectId)}}/>:<p className="text-sm">Choose a client to find its invoices.</p>}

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
              { label: "Part received", value: PaymentStatus.PARTIAL },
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

        <ReceiptReview clientId={clientId} invoiceId={invoiceId} amount={amount} reference={reference} method={method} excludeId={payment?.id} existingAmount={payment?.amount||0} onBlocked={setReceiptBlocked}/><div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={isLoading||receiptBlocked}>
            {isLoading ? "Saving..." : isEditing ? "Update Payment" : "Record Payment"}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
