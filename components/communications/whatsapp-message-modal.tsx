"use client";

import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { MessageSquare, ExternalLink, Check, Clock, AlertTriangle } from "lucide-react";
import { DEFAULT_TEMPLATES, interpolateTemplate, generateWhatsAppUrl } from "@/lib/communication/constants";

export interface WhatsAppMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  recipientName: string;
  recipientPhone?: string;
  clientId?: string;
  leadId?: string;
  projectId?: string;
  opportunityId?: string;
  defaultTemplateKey?: string;
  variables?: Record<string, string | number | undefined | null>;
  onSentConfirmed?: () => void;
}

export function WhatsAppMessageModal({
  isOpen,
  onClose,
  recipientName,
  recipientPhone = "",
  clientId,
  leadId,
  projectId,
  opportunityId,
  defaultTemplateKey = "LEAD_ACKNOWLEDGEMENT",
  variables = {},
  onSentConfirmed,
}: WhatsAppMessageModalProps) {
  const [selectedTemplateKey, setSelectedTemplateKey] = React.useState(defaultTemplateKey);
  const [phone, setPhone] = React.useState(recipientPhone);
  const [messageText, setMessageText] = React.useState("");
  const [preparedCommId, setPreparedCommId] = React.useState<string | null>(null);
  const [isSent, setIsSent] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Initialize or re-interpolate on open / template change
  React.useEffect(() => {
    if (isOpen) {
      setPhone(recipientPhone);
      setIsSent(false);
      setPreparedCommId(null);
      setError(null);

      const tpl = DEFAULT_TEMPLATES.find((t) => t.key === selectedTemplateKey) || DEFAULT_TEMPLATES[0];
      const mergedVars = {
        contactName: recipientName,
        ...variables,
      };
      setMessageText(interpolateTemplate(tpl.body, mergedVars));
    }
  }, [isOpen, recipientName, recipientPhone, selectedTemplateKey, variables]);

  const handleTemplateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value;
    setSelectedTemplateKey(key);
    const tpl = DEFAULT_TEMPLATES.find((t) => t.key === key);
    if (tpl) {
      const mergedVars = {
        contactName: recipientName,
        ...variables,
      };
      setMessageText(interpolateTemplate(tpl.body, mergedVars));
    }
  };

  const handleOpenWhatsApp = async () => {
    if (!phone.trim()) {
      setError("Please provide a valid recipient phone number.");
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // 1. Prepare Communication Log in database
      const res = await fetch("/api/communications/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateKey: selectedTemplateKey,
          customBody: messageText,
          recipientName,
          recipientPhone: phone,
          clientId,
          leadId,
          projectId,
          opportunityId,
          variables,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Failed to prepare communication");
      }

      setPreparedCommId(data.data.communication.id);

      // 2. Open WhatsApp in new tab
      const waUrl = data.data.whatsAppUrl || generateWhatsAppUrl(phone, messageText);
      window.open(waUrl, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      setError(err.message || "Could not launch WhatsApp");
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsSent = async () => {
    if (!preparedCommId) {
      // If not prepared yet, prepare first then mark sent
      await handleOpenWhatsApp();
    }

    if (preparedCommId) {
      try {
        setLoading(true);
        const response = await fetch(`/api/communications/${preparedCommId}/mark-sent`, {
          method: "POST",
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error?.message || "Failed to mark sent");
        setIsSent(true);
        onSentConfirmed?.();
      } catch (err: any) {
        setError(err.message || "Failed to mark sent");
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`WhatsApp Message — ${recipientName}`}
      description="Preview and send zero-cost WhatsApp messages using verified corporate templates."
      className="max-w-xl"
    >
      <div className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-center space-x-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
            Choose Message Template
          </label>
          <Select
            value={selectedTemplateKey}
            onChange={handleTemplateChange}
            options={DEFAULT_TEMPLATES.map((t) => ({ label: t.title, value: t.key }))}
          />
        </div>

        <div>
          <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
            Recipient WhatsApp Number (with Country Code)
          </label>
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-slate-700 dark:text-slate-300">
              Message Content (Editable)
            </label>
            <span className="text-[10px] text-slate-400">Variables automatically resolved</span>
          </div>
          <textarea
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            rows={5}
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 font-sans text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none leading-relaxed"
          />
        </div>

        {/* Action Controls */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            {isSent ? (
              <span className="inline-flex items-center text-emerald-700 dark:text-emerald-400 font-bold text-xs bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md border border-emerald-200">
                <Check className="h-3.5 w-3.5 mr-1" />
                Marked as Sent
              </span>
            ) : preparedCommId ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkAsSent}
                disabled={loading}
                className="text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-50"
              >
                <Check className="h-3.5 w-3.5 mr-1" />
                Confirm Sent Manually
              </Button>
            ) : null}
          </div>

          <div className="flex items-center space-x-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleOpenWhatsApp}
              disabled={loading}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md"
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
              Open WhatsApp
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
