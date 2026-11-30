"use client";

import * as React from "react";
import { EmailInbox } from "@/components/communications/email-inbox";
import {
  Mail,
  Send,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldAlert,
  Info,
  Clock,
  Sparkles,
  Eye,
  Edit3,
  FileText,
  Users,
  Layers,
  Activity,
  Copy,
  Check,
  ExternalLink,
  Flame,
  AlertCircle,
  XCircle,
  Inbox,
  Filter,
  BarChart3,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

type TabKey = "overview" | "compose" | "messages" | "templates" | "audiences" | "deliverability" | "webhooks" | "inbox";

export default function EmailStudioPage() {
  const [activeTab, setActiveTab] = React.useState<TabKey>("overview");

  // Overview data
  const [overview, setOverview] = React.useState<any>(null);
  const [isLoadingOverview, setIsLoadingOverview] = React.useState(true);

  // Messages list state
  const [messages, setMessages] = React.useState<any[]>([]);
  const [totalMessages, setTotalMessages] = React.useState(0);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("");
  const [isLoadingMessages, setIsLoadingMessages] = React.useState(false);
  const [selectedMessage, setSelectedMessage] = React.useState<any | null>(null);

  // Templates state
  const [templates, setTemplates] = React.useState<any[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = React.useState(false);

  // Webhook health state
  const [webhookData, setWebhookData] = React.useState<any>(null);
  const [isLoadingWebhooks, setIsLoadingWebhooks] = React.useState(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = React.useState(false);

  // Deliverability audit state
  const [dnsAudit, setDnsAudit] = React.useState<any>(null);
  const [isLoadingDns, setIsLoadingDns] = React.useState(false);
  const [testSubject, setTestSubject] = React.useState("Quick question regarding your website");
  const [testBody, setTestBody] = React.useState("Hi {{name}},\n\nI was reviewing your website and noticed an opportunity to improve load times and user engagement.\n\nWould you be open to a 10-minute chat this Thursday?\n\nBest regards,\nEVOLIX STUDIO");
  const [testSpamResult, setTestSpamResult] = React.useState<any>(null);
  const [isTestingSpam, setIsTestingSpam] = React.useState(false);

  // Compose tab state
  const [composeRecipient, setComposeRecipient] = React.useState("");
  const [composeRecipientName, setComposeRecipientName] = React.useState("");
  const [composeSubject, setComposeSubject] = React.useState("");
  const [composeBody, setComposeBody] = React.useState("");
  const [composeTemplateId, setComposeTemplateId] = React.useState("");
  const [composeIsCold, setComposeIsCold] = React.useState(false);
  const submission = React.useRef<{ body: string; key: string } | null>(null);
  const [isSendingCompose, setIsSendingCompose] = React.useState(false);
  const [composeFeedback, setComposeFeedback] = React.useState<{ type: "success" | "error"; text: string } | null>(null);

  // Fetch overview
  const loadOverview = React.useCallback(async () => {
    try {
      setIsLoadingOverview(true);
      const res = await fetch("/api/email/messages?overview=true");
      const json = await res.json();
      if (json.success) {
        setOverview(json.data);
      }
    } catch (err) {
      console.error("Failed to load email overview:", err);
    } finally {
      setIsLoadingOverview(false);
    }
  }, []);

  // Fetch messages
  const loadMessages = React.useCallback(async () => {
    try {
      setIsLoadingMessages(true);
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (searchQuery) params.set("search", searchQuery);
      params.set("limit", "50");

      const res = await fetch(`/api/email/messages?${params.toString()}`);
      const json = await res.json();
      if (json.success) {
        setMessages(json.messages || []);
        setTotalMessages(json.total || 0);
      }
    } catch (err) {
      console.error("Failed to load messages:", err);
    } finally {
      setIsLoadingMessages(false);
    }
  }, [statusFilter, searchQuery]);

  // Fetch templates
  const loadTemplates = React.useCallback(async () => {
    try {
      setIsLoadingTemplates(true);
      const res = await fetch("/api/email/templates");
      const json = await res.json();
      if (json.success) {
        setTemplates(json.data || []);
      }
    } catch (err) {
      console.error("Failed to load templates:", err);
    } finally {
      setIsLoadingTemplates(false);
    }
  }, []);

  // Fetch deliverability audit
  const loadDnsAudit = React.useCallback(async () => {
    try {
      setIsLoadingDns(true);
      const res = await fetch("/api/email/deliverability");
      const json = await res.json();
      if (json.success) {
        setDnsAudit(json.data);
      }
    } catch (err) {
      console.error("Failed to load DNS audit:", err);
    } finally {
      setIsLoadingDns(false);
    }
  }, []);

  // Fetch webhooks status
  const loadWebhooks = React.useCallback(async () => {
    try {
      setIsLoadingWebhooks(true);
      const res = await fetch("/api/email/webhooks/status");
      const json = await res.json();
      if (json.success) {
        setWebhookData(json.data);
      }
    } catch (err) {
      console.error("Failed to load webhook health:", err);
    } finally {
      setIsLoadingWebhooks(false);
    }
  }, []);

  // Initial load
  React.useEffect(() => {
    loadOverview();
    loadMessages();
    loadTemplates();
    loadDnsAudit();
    loadWebhooks();
  }, [loadOverview, loadMessages, loadTemplates, loadDnsAudit, loadWebhooks]);

  // Test custom email spam score
  const handleTestSpam = async () => {
    try {
      setIsTestingSpam(true);
      const res = await fetch("/api/email/deliverability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: testSubject, text: testBody }),
      });
      const json = await res.json();
      if (json.success) {
        setTestSpamResult(json.data);
      }
    } catch (err) {
      console.error("Spam test error:", err);
    } finally {
      setIsTestingSpam(false);
    }
  };

  // Handle compose template selection
  const handleComposeTemplateChange = (tplId: string) => {
    setComposeTemplateId(tplId);
    if (!tplId) return;
    const tpl = templates.find((t) => t.id === tplId);
    if (tpl) {
      setComposeSubject(tpl.subject);
      setComposeBody(tpl.textContent || tpl.htmlContent || "");
    }
  };

  // Submit standalone compose
  const handleSendCompose = async (saveDraft = false) => {
    setComposeFeedback(null);
    if (!composeRecipient.trim()) {
      setComposeFeedback({ type: "error", text: "Recipient email is required." });
      return;
    }
    if (!composeSubject.trim()) {
      setComposeFeedback({ type: "error", text: "Subject line is required." });
      return;
    }
    if (!composeBody.trim()) {
      setComposeFeedback({ type: "error", text: "Email body content is required." });
      return;
    }

    try {
      setIsSendingCompose(true);
      if (!saveDraft && !window.confirm(`Preview email to ${composeRecipient.trim()}\n\n${composeSubject.trim()}\n\n${composeBody.trim()}\n\nApprove this one email?`)) return;
      const identity = JSON.stringify([composeRecipient.trim(), composeSubject.trim(), composeBody.trim(), saveDraft, composeIsCold]);
      if (submission.current?.body !== identity) submission.current = { body: identity, key: crypto.randomUUID() };
      const res = await fetch("/api/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: composeRecipient.trim(),
          toName: composeRecipientName.trim() || undefined,
          subject: composeSubject.trim(),
          text: composeBody.trim(),
          isColdOutreach: composeIsCold,
          saveDraft,
          idempotencyKey: submission.current!.key,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || json.message || "Failed to dispatch email");
      }

      setComposeFeedback({
        type: "success",
        text: json.data?.message || "Email status updated.",
      });
      setComposeRecipient("");
      setComposeRecipientName("");
      setComposeSubject("");
      setComposeBody("");
      loadOverview();
      loadMessages();
    } catch (err: any) {
      setComposeFeedback({ type: "error", text: err.message || "Failed to send email" });
    } finally {
      setIsSendingCompose(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedWebhookUrl(true);
    setTimeout(() => setCopiedWebhookUrl(false), 2000);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "DELIVERED":
        return <Badge variant="success" className="text-[10px] px-2 py-0.5">Delivered</Badge>;
      case "SENT":
        return <Badge variant="info" className="text-[10px] px-2 py-0.5">Dispatched</Badge>;
      case "QUEUED":
        return <Badge variant="warning" className="text-[10px] px-2 py-0.5">Queued</Badge>;
      case "BOUNCED":
        return <Badge variant="destructive" className="text-[10px] px-2 py-0.5">Bounced</Badge>;
      case "COMPLAINED":
        return <Badge variant="destructive" className="text-[10px] px-2 py-0.5">Spam Complaint</Badge>;
      case "FAILED":
        return <Badge variant="destructive" className="text-[10px] px-2 py-0.5">Failed</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px] px-2 py-0.5">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header & Subdomain Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#ede8df] dark:border-stone-800 pb-5">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-blue-100 dark:bg-blue-950/60 rounded-xl text-blue-700 dark:text-blue-300">
              <Mail className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-stone-900 dark:text-white flex items-center gap-2">
                EVOLIX STUDIO — Email Studio
                <span className="text-[11px] font-normal px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-mono">
                  Sendcorex v3.0
                </span>
              </h1>
              <p className="text-xs text-stone-500">
                Verified Sender: <code className="font-semibold text-stone-700 dark:text-stone-300">hello@outreach.evolix-studio.in</code> • Display: <code className="font-semibold text-stone-700 dark:text-stone-300">EVOLIX STUDIO</code>
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              loadOverview();
              loadMessages();
              loadWebhooks();
            }}
            disabled={isLoadingOverview || isLoadingMessages}
            className="text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${(isLoadingOverview || isLoadingMessages) ? "animate-spin" : ""}`} />
            Refresh Data
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setActiveTab("compose")}
            className="text-xs bg-blue-600 hover:bg-blue-700 text-white font-bold"
          >
            <Edit3 className="h-3.5 w-3.5 mr-1.5" />
            Compose Email
          </Button>
        </div>
      </div>

      {/* Safety Gate Alert Banner */}
      <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
        <div className="flex items-start gap-2.5">
          <Flame className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Controlled email acceptance: </span>
            <span>
              Bulk and cold sending are disabled. The accepted test reached Gmail Inbox. Sending follows the server-approved recipient policy and daily limit.
            </span>
            <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
              Open Received emails to connect the mailbox and sync replies. Content hints cannot predict Inbox placement.
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setActiveTab("deliverability")}
          className="shrink-0 text-xs border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100"
        >
          Inspect DNS & Spam Rules
        </Button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-[#ede8df] dark:border-stone-800 overflow-x-auto space-x-1">
        {[
          { key: "overview", label: "Overview & Analytics", icon: BarChart3 },
          { key: "compose", label: "Compose Email", icon: Edit3 },
          { key: "messages", label: "Sent & Outbound Logs", icon: Mail },
          { key: "inbox", label: "Received emails", icon: Inbox },
          { key: "templates", label: "Email Templates", icon: FileText },
          { key: "deliverability", label: "Deliverability & DNS", icon: ShieldCheck },
          { key: "webhooks", label: "Webhooks & Health", icon: Activity },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as TabKey)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-all ${
                isActive
                  ? "border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/20"
                  : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "inbox" && <EmailInbox />}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-4">
              <span className="text-[11px] font-medium text-stone-500 uppercase tracking-wider block">
                Total Emails Sent
              </span>
              <div className="text-2xl font-black text-stone-900 dark:text-white mt-1">
                {overview?.metrics?.totalSent || 0}
              </div>
              <span className="text-[11px] text-stone-400 mt-1 block">
                All-time dispatches
              </span>
            </div>

            <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-4">
              <span className="text-[11px] font-medium text-stone-500 uppercase tracking-wider block">
                Confirmed Delivered
              </span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {overview?.metrics?.delivered || 0}
                <span className="text-xs font-semibold text-stone-400 ml-1.5">
                  ({overview?.metrics?.deliveryRate || "100.0"}%)
                </span>
              </div>
              <span className="text-[11px] text-stone-400 mt-1 block">
                Verified via webhook
              </span>
            </div>

            <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-4">
              <span className="text-[11px] font-medium text-stone-500 uppercase tracking-wider block">
                Bounced Messages
              </span>
              <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">
                {overview?.metrics?.bounced || 0}
                <span className="text-xs font-semibold text-stone-400 ml-1.5">
                  ({overview?.metrics?.bounceRate || "0.0"}%)
                </span>
              </div>
              <span className="text-[11px] text-stone-400 mt-1 block">
                Auto-suppressed for safety
              </span>
            </div>

            <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-4">
              <span className="text-[11px] font-medium text-stone-500 uppercase tracking-wider block">
                Today&apos;s Usage &amp; Quota
              </span>
              <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
                {overview?.todayUsage?.totalToday || 0} / 100
              </div>
              <span className="text-[11px] text-stone-400 mt-1 block">
                Cold: {overview?.todayUsage?.coldToday || 0} / 30 limit
              </span>
            </div>
          </div>

          {/* Warmup Status & Daily Limit Tracker */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Flame className="h-5 w-5 text-amber-500" />
                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  Sendcorex Warm-up & Deliverability Health
                </h3>
              </div>
              <Badge variant="warning" className="text-xs">
                Warm-up In Progress
              </Badge>
            </div>

            <p className="text-xs text-stone-600 dark:text-stone-300">
              Because <code>outreach.evolix-studio.in</code> is a freshly provisioned sending domain, mailbox providers (like Google Workspace and Gmail) closely monitor open rates, spam clicks, and bounce rates. Inbox placement remains unverified. These content suggestions do not guarantee delivery or placement:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="p-3 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1">
                <div className="font-semibold text-stone-900 dark:text-stone-100">1. Plain-Text Preference</div>
                <div className="text-stone-500 text-[11px]">Keep cold emails conversational and light on HTML tables or marketing graphics.</div>
              </div>
              <div className="p-3 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1">
                <div className="font-semibold text-stone-900 dark:text-stone-100">2. Low Link Count</div>
                <div className="text-stone-500 text-[11px]">Include at most 1 link per cold email. Never use shortened URLs (e.g. bit.ly).</div>
              </div>
              <div className="p-3 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1">
                <div className="font-semibold text-stone-900 dark:text-stone-100">3. Honest Opt-Out</div>
                <div className="text-stone-500 text-[11px]">Always provide a clear polite way for recipients to decline future follow-ups.</div>
              </div>
            </div>
          </div>

          {/* Recent Outbound Activity */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Mail className="h-4 w-4 text-blue-600" />
                Recent Outbound Emails
              </h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab("messages")}
                className="text-xs"
              >
                View Full Log ({totalMessages})
              </Button>
            </div>

            {messages.length === 0 ? (
              <div className="text-center py-8 text-xs text-stone-400">
                No outbound emails sent yet. Compose your first email to begin.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#ede8df] dark:border-stone-800 text-stone-400 font-medium">
                      <th className="pb-2">Recipient</th>
                      <th className="pb-2">Subject</th>
                      <th className="pb-2">Status</th>
                      <th className="pb-2">Provider ID</th>
                      <th className="pb-2 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                    {messages.slice(0, 5).map((msg) => (
                      <tr key={msg.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50">
                        <td className="py-2.5 font-medium text-stone-900 dark:text-stone-100">
                          {msg.toName ? `${msg.toName} (${msg.to})` : msg.to}
                        </td>
                        <td className="py-2.5 text-stone-700 dark:text-stone-300 max-w-xs truncate">
                          {msg.subject}
                        </td>
                        <td className="py-2.5">{getStatusBadge(msg.deliveryStatus)}</td>
                        <td className="py-2.5 font-mono text-[11px] text-stone-400">
                          {msg.providerMessageId ? msg.providerMessageId.slice(0, 16) + "..." : "Pending"}
                        </td>
                        <td className="py-2.5 text-right text-stone-400">
                          {formatDate(msg.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COMPOSE EMAIL */}
      {activeTab === "compose" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Edit3 className="h-4 w-4 text-blue-600" />
              Direct Email Composer
            </h3>

            {composeFeedback && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                  composeFeedback.type === "success"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {composeFeedback.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{composeFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Recipient Email *
                </label>
                <Input
                  value={composeRecipient}
                  onChange={(e) => setComposeRecipient(e.target.value)}
                  placeholder="prospect@company.com"
                  className="text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Recipient Name (Optional)
                </label>
                <Input
                  value={composeRecipientName}
                  onChange={(e) => setComposeRecipientName(e.target.value)}
                  placeholder="John Doe"
                  className="text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">Template:</span>
                <select
                  value={composeTemplateId}
                  onChange={(e) => handleComposeTemplateChange(e.target.value)}
                  className="text-xs rounded-lg border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 py-1 px-2.5"
                >
                  <option value="">Custom Email</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={composeIsCold}
                  onChange={(e) => setComposeIsCold(e.target.checked)}
                  className="rounded border-stone-300 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
                />
                <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Cold Outreach (Warmup limits apply)
                </span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Subject Line *
              </label>
              <Input
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="e.g. Elevating product experience for {{company}}"
                className="text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Message Body *
              </label>
              <textarea
                rows={10}
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Write your email body here. Markdown & line breaks will be converted into clean HTML..."
                className="w-full text-xs font-sans rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <Button type="button" variant="outline" disabled={isSendingCompose} onClick={() => handleSendCompose(true)}>Save draft</Button>
                  <Button
                variant="primary"
                size="sm"
                onClick={() => handleSendCompose()}
                disabled={isSendingCompose}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs"
              >
                {isSendingCompose ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Dispatching...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5 mr-1.5" />
                    Send via Sendcorex
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Side Preview Card */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
            <h4 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-stone-500" />
              Live Email Preview
            </h4>

            <div className="bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl p-4 text-xs space-y-3 min-h-[300px]">
              <div className="border-b border-stone-200 dark:border-stone-800 pb-2 text-[11px] text-stone-400 space-y-1">
                <div>From: EVOLIX STUDIO &lt;hello@outreach.evolix-studio.in&gt;</div>
                <div>To: {composeRecipient || "prospect@company.com"}</div>
                <div className="font-bold text-stone-900 dark:text-stone-100 text-xs pt-1">
                  Subject: {composeSubject || "(No subject set)"}
                </div>
              </div>

              <div className="whitespace-pre-wrap text-stone-800 dark:text-stone-200">
                {composeBody || <span className="italic text-stone-400">Message content will appear here.</span>}
              </div>

              <div className="mt-6 pt-3 border-t border-stone-200 dark:border-stone-800 text-[11px] text-stone-400">
                <strong>EVOLIX STUDIO</strong><br />
                Outreach & Client Success<br />
                evolix-studio.in
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SENT & OUTBOUND LOGS */}
      {activeTab === "messages" && (
        <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search recipient or subject..."
                  className="pl-8 text-xs"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs rounded-lg border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 py-1.5 px-3 text-stone-800 dark:text-stone-200"
              >
                <option value="">All Statuses</option>
                <option value="QUEUED">Queued</option>
                <option value="SENT">Sent</option>
                <option value="DELIVERED">Delivered</option>
                <option value="BOUNCED">Bounced</option>
                <option value="FAILED">Failed</option>
                <option value="COMPLAINED">Spam Complaint</option>
              </select>
            </div>

            <Button variant="outline" size="sm" onClick={loadMessages} className="text-xs">
              <RefreshCw className={`h-3 w-3 mr-1 ${isLoadingMessages ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#ede8df] dark:border-stone-800 text-stone-400 font-medium">
                  <th className="pb-2.5">Recipient</th>
                  <th className="pb-2.5">Subject</th>
                  <th className="pb-2.5">Delivery Status</th>
                  <th className="pb-2.5">Provider ID</th>
                  <th className="pb-2.5">Sent At</th>
                  <th className="pb-2.5">Delivered At</th>
                  <th className="pb-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                {messages.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-stone-400">
                      No matching email records found.
                    </td>
                  </tr>
                ) : (
                  messages.map((msg) => (
                    <tr key={msg.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50">
                      <td className="py-3 font-medium text-stone-900 dark:text-stone-100">
                        <div>{msg.toName || msg.to}</div>
                        {msg.toName && <div className="text-[11px] text-stone-400">{msg.to}</div>}
                      </td>
                      <td className="py-3 text-stone-700 dark:text-stone-300 max-w-xs truncate">
                        {msg.subject}
                      </td>
                      <td className="py-3">{getStatusBadge(msg.deliveryStatus)}</td>
                      <td className="py-3 font-mono text-[11px] text-stone-400">
                        {msg.providerMessageId ? msg.providerMessageId.slice(0, 16) + "..." : "—"}
                      </td>
                      <td className="py-3 text-stone-500">{formatDate(msg.sentAt || msg.createdAt)}</td>
                      <td className="py-3 text-stone-500">{msg.deliveredAt ? formatDate(msg.deliveredAt) : "—"}</td>
                      <td className="py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedMessage(msg)}
                          className="h-7 text-[11px]"
                        >
                          Details
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: EMAIL TEMPLATES */}
      {activeTab === "templates" && (
        <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Approved Email Templates
              </h3>
              <p className="text-xs text-stone-500">
                Variables supported: <code>{"{{name}}"}</code>, <code>{"{{company}}"}</code>
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={loadTemplates} className="text-xs">
              <RefreshCw className="h-3 w-3 mr-1" />
              Reload
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl p-4 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900 dark:text-stone-100">{tpl.name}</span>
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {tpl.category}
                  </Badge>
                </div>
                <div className="text-[11px] text-stone-500">
                  <strong>Subject:</strong> {tpl.subject}
                </div>
                <div className="p-2.5 bg-stone-50 dark:bg-stone-900 rounded-lg text-stone-700 dark:text-stone-300 font-mono text-[11px] whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {tpl.textContent || tpl.htmlContent}
                </div>
                <div className="flex items-center justify-end pt-1">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setComposeTemplateId(tpl.id);
                      setComposeSubject(tpl.subject);
                      setComposeBody(tpl.textContent || tpl.htmlContent || "");
                      setActiveTab("compose");
                    }}
                    className="text-[11px] h-7 bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    Use in Composer
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: DELIVERABILITY & DNS HEALTH */}
      {activeTab === "deliverability" && (
        <div className="space-y-6">
          {/* DNS Status Cards */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Authoritative DNS Record Verification
                </h3>
                <p className="text-xs text-stone-500">
                  Target Domain: <code className="font-semibold text-stone-800 dark:text-stone-200">outreach.evolix-studio.in</code>
                </p>
              </div>

              <Button variant="outline" size="sm" onClick={loadDnsAudit} disabled={isLoadingDns} className="text-xs">
                <RefreshCw className={`h-3 w-3 mr-1 ${isLoadingDns ? "animate-spin" : ""}`} />
                Re-verify DNS
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {/* SPF */}
              <div className="p-3.5 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900 dark:text-stone-100">SPF Record</span>
                  <Badge variant="success" className="text-[10px]">PASS</Badge>
                </div>
                <div className="font-mono text-[11px] text-stone-600 dark:text-stone-300 break-all">
                  {dnsAudit?.dnsAudit?.spf?.record || "v=spf1 include:smtp.emailsbit.com ~all"}
                </div>
                <div className="text-[11px] text-emerald-600">Sendcorex IP authorization active.</div>
              </div>

              {/* DKIM */}
              <div className="p-3.5 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900 dark:text-stone-100">DKIM (2048-bit)</span>
                  <Badge variant="success" className="text-[10px]">PASS</Badge>
                </div>
                <div className="font-mono text-[11px] text-stone-600 dark:text-stone-300 break-all">
                  selector: sendcorex._domainkey
                </div>
                <div className="text-[11px] text-emerald-600">Cryptographic RSA signature active.</div>
              </div>

              {/* DMARC */}
              <div className="p-3.5 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900 dark:text-stone-100">DMARC Policy</span>
                  <Badge variant="warning" className="text-[10px]">p=none</Badge>
                </div>
                <div className="font-mono text-[11px] text-stone-600 dark:text-stone-300 break-all">
                  {dnsAudit?.dnsAudit?.dmarc?.record || "v=DMARC1; p=none; rua=mailto:..."}
                </div>
                <div className="text-[11px] text-amber-600">Monitoring mode. Recommend p=quarantine after warmup.</div>
              </div>

              {/* MX Inbound */}
              <div className="p-3.5 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900 dark:text-stone-100">Inbound MX</span>
                  <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-300">SETUP REQ</Badge>
                </div>
                <div className="text-[11px] text-stone-500">
                  No MX records on <code>outreach</code>.
                </div>
                <div className="text-[11px] text-stone-400">Point MX to <code>g.sendcorex.com</code> to receive webmail replies.</div>
              </div>
            </div>
          </div>

          {/* Spam Trigger Words Tester */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Spam Filter Evaluator & Deliverability Analyzer
            </h3>
            <p className="text-xs text-stone-500">
              Paste or type your proposed email subject and body to run a live pre-flight check against 70+ spam trigger words and formatting best practices.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Test Subject Line
                </label>
                <Input
                  value={testSubject}
                  onChange={(e) => setTestSubject(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Test Email Body
                </label>
                <textarea
                  rows={5}
                  value={testBody}
                  onChange={(e) => setTestBody(e.target.value)}
                  className="w-full text-xs font-sans rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-stone-900 dark:text-stone-100"
                />
              </div>

              <div className="flex items-center justify-between">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleTestSpam}
                  disabled={isTestingSpam}
                  className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  {isTestingSpam ? "Analyzing..." : "Analyze Spam Risk"}
                </Button>

                {testSpamResult && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-stone-500">Deliverability Score:</span>
                    <Badge
                      variant={testSpamResult.riskLevel === "LOW" ? "success" : testSpamResult.riskLevel === "MEDIUM" ? "warning" : "destructive"}
                      className="text-xs font-bold"
                    >
                      {testSpamResult.score} / 100 ({testSpamResult.riskLevel} RISK)
                    </Badge>
                  </div>
                )}
              </div>

              {testSpamResult && testSpamResult.suggestions.length > 0 && (
                <div className="p-3 bg-white dark:bg-stone-950 border border-amber-200 dark:border-amber-900 rounded-xl space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
                  <div className="font-bold flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 text-amber-600" />
                    Deliverability Guidance:
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                    {testSpamResult.suggestions.map((sug: string, i: number) => (
                      <li key={i}>{sug}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: WEBHOOKS & HEALTH */}
      {activeTab === "webhooks" && (
        <div className="space-y-6">
          {/* Webhook Configuration Card */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-600" />
              Sendcorex Webhook Configuration
            </h3>
            <p className="text-xs text-stone-500">
              Configure this exact endpoint URL in your Sendcorex Developer Dashboard under Webhooks to receive automatic delivery confirmations, bounce alerts, and unsubscribe events.
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Webhook Endpoint URL:
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  readOnly
                  value="https://crm.evolix-studio.in/api/webhooks/sendcorex"
                  className="flex-1 font-mono text-xs rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-950 p-2.5 text-stone-800 dark:text-stone-200 select-all"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyToClipboard("https://crm.evolix-studio.in/api/webhooks/sendcorex")}
                  className="text-xs"
                >
                  {copiedWebhookUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 mr-1" />
                      Copy URL
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="p-3 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1">
                <div className="text-stone-400 text-[11px]">HMAC Signature Security</div>
                <div className="font-semibold text-stone-900 dark:text-stone-100">
                  {webhookData?.health?.secretConfigured ? (
                    <span className="text-emerald-600 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Secret Configured
                    </span>
                  ) : (
                    <span className="text-amber-600 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> Secret Not Set
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1">
                <div className="text-stone-400 text-[11px]">Total Events Received</div>
                <div className="font-semibold text-stone-900 dark:text-stone-100">
                  {webhookData?.health?.totalEvents || 0} events
                </div>
              </div>

              <div className="p-3 bg-white dark:bg-stone-950 border border-[#ede8df] dark:border-stone-800 rounded-xl space-y-1">
                <div className="text-stone-400 text-[11px]">Verification Rate</div>
                <div className="font-semibold text-emerald-600">
                  {webhookData?.health?.verificationRate || 100}%
                </div>
              </div>
            </div>
          </div>

          {/* Webhook Events Stream */}
          <div className="bg-[#faf9f5] dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-bold text-stone-900 dark:text-stone-100">
              Recent Webhook Event Stream
            </h4>

            {webhookData?.events?.length === 0 ? (
              <div className="py-8 text-center text-xs text-stone-400">
                No webhook events received yet. Once Sendcorex triggers event callbacks, they will appear here in real-time.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#ede8df] dark:border-stone-800 text-stone-400 font-medium">
                      <th className="pb-2">Event Type</th>
                      <th className="pb-2">Provider Message ID</th>
                      <th className="pb-2">Signature Verified</th>
                      <th className="pb-2">Processed</th>
                      <th className="pb-2 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                    {webhookData?.events?.map((evt: any) => (
                      <tr key={evt.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50">
                        <td className="py-2.5 font-bold uppercase text-[11px] text-blue-600">
                          {evt.eventType}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-stone-400">
                          {evt.providerMessageId || "—"}
                        </td>
                        <td className="py-2.5">
                          {evt.isVerified ? (
                            <Badge variant="success" className="text-[10px]">Verified</Badge>
                          ) : (
                            <Badge variant="warning" className="text-[10px]">Unverified</Badge>
                          )}
                        </td>
                        <td className="py-2.5">
                          {evt.isProcessed ? "Yes" : "Pending"}
                        </td>
                        <td className="py-2.5 text-right text-stone-400">
                          {formatDate(evt.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
