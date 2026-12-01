"use client";

import * as React from "react";
import {
  Mail,
  Send,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Eye,
  Edit3,
  ShieldCheck,
  ShieldAlert,
  Info,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LeadItem } from "@/types/lead";

export interface LeadEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: LeadItem | null;
  onSuccess?: () => void;
}

export function LeadEmailModal({
  isOpen,
  onClose,
  lead,
  onSuccess,
}: LeadEmailModalProps) {
  const [templates, setTemplates] = React.useState<any[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = React.useState<string>("");
  const [subject, setSubject] = React.useState("");
  const [bodyText, setBodyText] = React.useState("");
  const [isColdOutreach, setIsColdOutreach] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"edit" | "preview">("edit");

  const submission = React.useRef<{ body: string; key: string } | null>(null);
  const [isSending, setIsSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  // Spam analysis state
  const [spamAnalysis, setSpamAnalysis] = React.useState<{
    score: number;
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    flaggedKeywords: string[];
    suggestions: string[];
  } | null>(null);
  const [isCheckingSpam, setIsCheckingSpam] = React.useState(false);

  // Load templates on open
  React.useEffect(() => {
    if (!isOpen) {
      setError(null);
      setSuccessMessage(null);
      return;
    }

    setSelectedTemplateId(""); setSubject(""); setBodyText(""); setActiveTab("edit"); submission.current = null;
    async function loadTemplates() {
      try {
        const res = await fetch("/api/email/templates");
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setTemplates(json.data);
          // Set default template if available
          if (json.data.length > 0) {
            const defaultTpl = json.data[0];
            setSelectedTemplateId(defaultTpl.id);
            applyTemplate(defaultTpl, lead);
          }
        }
      } catch (err) {
        console.error("Failed to load templates:", err);
      }
    }

    loadTemplates();
  }, [isOpen, lead]);

  const applyTemplate = (tpl: any, currentLead: LeadItem | null) => {
    if (!tpl) return;
    const name = currentLead?.name || "there";
    const company = currentLead?.companyName || currentLead?.name || "your company";

    const sub = tpl.subject
      .replace(/\{\{name\}\}/gi, name)
      .replace(/\{\{company\}\}/gi, company);
    const body = (tpl.textContent || tpl.htmlContent || "")
      .replace(/\{\{name\}\}/gi, name)
      .replace(/\{\{company\}\}/gi, company);

    setSubject(sub);
    setBodyText(body);
    setIsColdOutreach(tpl.category !== "TRANSACTIONAL");
  };

  const handleTemplateSelect = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (!tplId) return;
    const tpl = templates.find((t) => t.id === tplId);
    if (tpl) {
      applyTemplate(tpl, lead);
    }
  };

  // Debounced Spam Score Check
  React.useEffect(() => {
    if (!subject && !bodyText) {
      setSpamAnalysis(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsCheckingSpam(true);
        const res = await fetch("/api/email/deliverability", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subject, text: bodyText }),
        });
        const json = await res.json();
        if (json.success) {
          setSpamAnalysis(json.data);
        }
      } catch (err) {
        console.warn("Spam check error:", err);
      } finally {
        setIsCheckingSpam(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [subject, bodyText]);

  const insertVariable = (varName: string) => {
    setBodyText((prev) => `${prev} {{${varName}}}`);
  };

  const handleSend = async () => {
    setError(null);
    setSuccessMessage(null);

    if (!lead || !lead.email) {
      setError("This lead does not have a valid email address configured.");
      return;
    }

    const recipientEmail = lead.email.trim();

    if (!subject.trim()) {
      setError("Please provide an email subject line.");
      return;
    }

    if (!bodyText.trim()) {
      setError("Please provide email body content.");
      return;
    }

    if (activeTab !== "preview") { setActiveTab("preview"); return; }
    if (!window.confirm(`Approve this single email to ${recipientEmail}?`)) return;
    try {
      setIsSending(true);

      const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1c1917; }
    p { margin-bottom: 1em; }
    .signature { margin-top: 2em; padding-top: 1em; border-top: 1px solid #e7e5e4; font-size: 13px; color: #78716c; }
  </style>
</head>
<body>
  <div>
    ${bodyText.split("\n").map(line => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") || "&nbsp;"}</p>`).join("")}
  </div>
  <div class="signature">
    <strong>EVOLIX STUDIO</strong><br>
    Outreach & Client Services<br>
    <a href="https://evolix-studio.in" style="color: #4f46e5; text-decoration: none;">evolix-studio.in</a>
  </div>
</body>
</html>
      `.trim();

      const identity = JSON.stringify([lead.id, recipientEmail, subject.trim(), bodyText.trim(), isColdOutreach]);
      if (submission.current?.body !== identity) submission.current = { body: identity, key: crypto.randomUUID() };
      const res = await fetch("/api/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: recipientEmail,
          toName: lead.name,
          subject: subject.trim(),
          text: bodyText.trim(),
          html: htmlContent,
          leadId: lead.id,
          isColdOutreach,
          idempotencyKey: submission.current!.key,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || json.message || "Failed to send email");
      }

      setSuccessMessage(
        json.data?.status === "QUEUED"
          ? "Email queued with Sendcorex for delivery. Message ID: " + (json.data.providerMessageId || "Recorded")
          : json.data?.message || "Email processed."
      );

      if (onSuccess) {
        setTimeout(() => {
          onSuccess();
          onClose();
        }, 1200);
      }
    } catch (err: any) {
      setError(err.message || "Failed to dispatch email");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Send Email via Sendcorex"
      className="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Recipient & Sender Metadata Card */}
        <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-xl p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-stone-500 font-medium">To (Recipient):</span>
            <span className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1">
              <Mail className="h-3 w-3 text-blue-600" />
              {lead?.name} &lt;{lead?.email || "No email"}&gt;
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-stone-500 font-medium">From (Verified Sender):</span>
            <span className="font-mono text-stone-700 dark:text-stone-300">
              EVOLIX STUDIO &lt;hello@outreach.evolix-studio.in&gt;
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-[#ede8df] dark:border-stone-800 pt-2">
            <span className="text-stone-500 font-medium">Outreach Mode:</span>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isColdOutreach}
                onChange={(e) => setIsColdOutreach(e.target.checked)}
                className="rounded border-stone-300 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
              />
              <span className="text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                Cold Outreach (30/day warmup cap enforced)
              </span>
            </label>
          </div>
        </div>

        {/* Template Selector & Variable Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">Template:</span>
            <select
              value={selectedTemplateId}
              onChange={(e) => handleTemplateSelect(e.target.value)}
              className="text-xs rounded-lg border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 py-1.5 px-2.5 text-stone-800 dark:text-stone-200 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Custom Email</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-stone-500">
            <span>Insert tag:</span>
            <button
              type="button"
              onClick={() => insertVariable("name")}
              className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-300 font-mono"
            >
              {"{{name}}"}
            </button>
            <button
              type="button"
              onClick={() => insertVariable("company")}
              className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-300 font-mono"
            >
              {"{{company}}"}
            </button>
          </div>
        </div>

        {/* Subject Input */}
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Subject Line
          </label>
          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Enhancing your digital experience at {{company}}"
            className="text-xs"
          />
        </div>

        {/* Tab Selector (Edit vs Preview) */}
        <div className="flex items-center justify-between border-b border-[#ede8df] dark:border-stone-800 pb-1">
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors ${
                activeTab === "edit"
                  ? "bg-white dark:bg-stone-900 border-t border-l border-r border-[#ede8df] dark:border-stone-800 text-stone-900 dark:text-stone-100 font-bold"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Edit3 className="h-3 w-3" />
              Compose
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors ${
                activeTab === "preview"
                  ? "bg-white dark:bg-stone-900 border-t border-l border-r border-[#ede8df] dark:border-stone-800 text-stone-900 dark:text-stone-100 font-bold"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Eye className="h-3 w-3" />
              Live Preview
            </button>
          </div>

          {/* Spam Risk Badge */}
          {spamAnalysis && (
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-stone-500 text-[11px]">Content hints (not inbox prediction):</span>
              {spamAnalysis.riskLevel === "LOW" && (
                <Badge variant="success" className="px-2 py-0.5 text-[11px] flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" /> Safe Score ({spamAnalysis.score}/100)
                </Badge>
              )}
              {spamAnalysis.riskLevel === "MEDIUM" && (
                <Badge variant="warning" className="px-2 py-0.5 text-[11px] flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 text-amber-600" /> Moderate ({spamAnalysis.score}/100)
                </Badge>
              )}
              {spamAnalysis.riskLevel === "HIGH" && (
                <Badge variant="destructive" className="px-2 py-0.5 text-[11px] flex items-center gap-1">
                  <ShieldAlert className="h-3 w-3 text-rose-600" /> High Risk ({spamAnalysis.score}/100)
                </Badge>
              )}
            </div>
          )}
        </div>

        {/* Editor or Preview Pane */}
        {activeTab === "edit" ? (
          <div>
            <textarea
              rows={8}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Write your email message here..."
              className="w-full text-xs font-sans rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>
        ) : (
          <div className="min-h-[200px] max-h-[300px] overflow-y-auto rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-4 text-xs font-sans text-stone-800 dark:text-stone-200">
            <div className="border-b border-[#ede8df] dark:border-stone-800 pb-2 mb-3">
              <div className="text-[11px] text-stone-400">Subject:</div>
              <div className="font-bold text-sm text-stone-900 dark:text-stone-100">{subject || "(No subject)"}</div>
            </div>
            <div className="space-y-2 whitespace-pre-wrap">
              {bodyText || <span className="text-stone-400 italic">No content written yet.</span>}
            </div>
            <div className="mt-6 pt-3 border-t border-stone-200 dark:border-stone-800 text-[11px] text-stone-500">
              <strong>EVOLIX STUDIO</strong><br />
              Outreach & Client Services<br />
              <span className="text-indigo-600">evolix-studio.in</span>
            </div>
          </div>
        )}

        {/* Spam Warnings & Suggestions */}
        {spamAnalysis && spamAnalysis.suggestions.length > 0 && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 text-amber-600" />
              Deliverability Recommendations:
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-[11px]">
              {spamAnalysis.suggestions.map((sug, idx) => (
                <li key={idx}>{sug}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Error and Success alerts */}
        {error && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <div>
              <span className="font-bold">Dispatch Error: </span>
              {error}
            </div>
          </div>
        )}

        {successMessage && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-end space-x-2 pt-2 border-t border-[#ede8df] dark:border-stone-800">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSend}
            disabled={isSending || !lead?.email}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
          >
            {isSending ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5 mr-1.5" />
                Confirm & Dispatch
              </>
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
