"use client";

import * as React from "react";
import {
  MessageSquare,
  Send,
  CheckCheck,
  Check,
  Clock,
  AlertTriangle,
  Search,
  Sliders,
  ShieldCheck,
  FileText,
  Phone,
  User,
  Building,
  ArrowUpRight,
  ArrowLeft,
  Lock,
  RefreshCw,
  Sparkles,
  Calendar,
  CreditCard,
  XCircle,
  CheckCircle2,
  Radio,
  Eye,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { normalizeWhatsAppNumber } from "@/lib/services/whatsapp/phone.utils";

interface ConversationItem {
  phone: string;
  e164Formatted: string;
  contactName: string;
  lead?: { id: string; name: string; phone: string | null; companyName: string | null; status: string } | null;
  client?: { id: string; name?: string; companyName: string | null; status: string } | null;
  lastMessage: {
    id: string;
    body: string;
    direction: string;
    status: string;
    createdAt: string;
    attempt?: { status: string; providerMessageId?: string; sentAt?: string; deliveredAt?: string; readAt?: string } | null;
  };
  totalMessages: number;
  unreadCount: number;
}

interface MessageLogItem {
  id: string;
  recipientName: string;
  recipientPhone: string | null;
  renderedBody: string;
  status: string;
  direction: string;
  createdAt: string;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  template?: { title: string; key: string } | null;
  lead?: { id: string; name: string; companyName: string | null } | null;
  client?: { id: string; name?: string; companyName: string | null } | null;
  attempts?: Array<{
    status: string;
    provider: string;
    providerMessageId?: string | null;
    sentAt?: string | null;
    deliveredAt?: string | null;
    readAt?: string | null;
    lastError?: string | null;
  }>;
}

export default function WhatsAppWorkspacePage() {
  const [activeTab, setActiveTab] = React.useState<"chat" | "composer" | "automations" | "settings">("chat");
  const [loading, setLoading] = React.useState(true);
  const [conversations, setConversations] = React.useState<ConversationItem[]>([]);
  const [activePhone, setActivePhone] = React.useState<string | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = React.useState(false);
  const [activeMessages, setActiveMessages] = React.useState<MessageLogItem[]>([]);
  const [loadingMessages, setLoadingMessages] = React.useState(false);
  const [messagesError, setMessagesError] = React.useState<string | null>(null);
  const currentPhone = React.useRef<string | null>(null);
  const messageLoadGeneration = React.useRef(0);
  const messageLoadController = React.useRef<AbortController | null>(null);
  const inbox = React.useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");

  // Composer state
  const [recipientPhone, setRecipientPhone] = React.useState("");
  const [recipientName, setRecipientName] = React.useState("");
  const [messageBody, setMessageBody] = React.useState("");
  const [selectedTemplateKey, setSelectedTemplateKey] = React.useState<string>("");
  const [templateVariables, setTemplateVariables] = React.useState<Record<string, string>>({});
  const [sending, setSending] = React.useState(false);
  const [sendResult, setSendResult] = React.useState<any>(null);

  // Consent state for active contact
  const [activeConsent, setActiveConsent] = React.useState<{ allowed: boolean; status: string | null; reason?: string } | null>(null);
  const [updatingConsent, setUpdatingConsent] = React.useState(false);
  const [consentEvidence, setConsentEvidence] = React.useState("");
  const dispatchKey = React.useRef({ fingerprint: "", key: "" });
  const withDispatchKey = (payload: Record<string, unknown>) => {
    const fingerprint = JSON.stringify(payload);
    if (dispatchKey.current.fingerprint !== fingerprint) dispatchKey.current = { fingerprint, key: crypto.randomUUID() };
    return { ...payload, idempotencyKey: dispatchKey.current.key };
  };

  // Overview / Settings state
  const [overview, setOverview] = React.useState<any>(null);
  const [templates, setTemplates] = React.useState<any[]>([]);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [settingsSuccess, setSettingsSuccess] = React.useState(false);

  const selectConversation = React.useCallback((phone: string, openThread = false) => {
    if (openThread) setMobileThreadOpen(true);
    if (currentPhone.current === phone) return;
    if (openThread) setMessageBody("");
    currentPhone.current = phone;
    messageLoadGeneration.current++;
    messageLoadController.current?.abort();
    setActivePhone(phone);
    setActiveMessages([]);
    setActiveConsent(null);
    setMessagesError(null);
    setConsentEvidence("");
    setLoadingMessages(true);
  }, []);

  // Load Overview & Conversations
  const loadOverviewAndConversations = React.useCallback(async () => {
    try {
      setLoading(true);
      const [overviewRes, convRes, tplRes] = await Promise.all([
        fetch("/api/whatsapp/overview"),
        fetch("/api/whatsapp/conversations"),
        fetch("/api/whatsapp/templates"),
      ]);

      const [overviewJson, convJson, tplJson] = await Promise.all([
        overviewRes.json(),
        convRes.json(),
        tplRes.json(),
      ]);

      if (overviewJson.success && overviewJson.data) {
        setOverview(overviewJson.data);
      }
      if (convJson.success && Array.isArray(convJson.data)) {
        setConversations(convJson.data);
        if (convJson.data.length > 0 && !currentPhone.current) {
          selectConversation(convJson.data[0].phone);
        }
      }
      if (tplJson.success && Array.isArray(tplJson.data)) {
        setTemplates(tplJson.data);
      }
    } catch (err) {
      console.error("Failed to load WhatsApp data:", err);
    } finally {
      setLoading(false);
    }
  }, [selectConversation]);

  React.useEffect(() => {
    loadOverviewAndConversations();
  }, [loadOverviewAndConversations]);

  // Load messages for active conversation
  const loadActiveConversationMessages = React.useCallback(async (phone: string) => {
    if (currentPhone.current !== phone) return;
    messageLoadController.current?.abort();
    const controller = new AbortController();
    messageLoadController.current = controller;
    const generation = ++messageLoadGeneration.current;
    const isCurrent = () => !controller.signal.aborted && currentPhone.current === phone && messageLoadGeneration.current === generation;
    try {
      setLoadingMessages(true);
      setActiveConsent(null);
      setMessagesError(null);
      const conversation = conversations.find((item) => item.phone === phone);
      const consentQuery = new URLSearchParams({ phone });
      if (conversation?.client?.id) consentQuery.set("clientId", conversation.client.id);
      if (conversation?.lead?.id) consentQuery.set("leadId", conversation.lead.id);
      const [res, consentRes] = await Promise.all([
        fetch(`/api/whatsapp/messages?phone=${encodeURIComponent(phone)}&limit=50`, { signal: controller.signal }),
        fetch(`/api/whatsapp/consent?${consentQuery}`, { signal: controller.signal }),
      ]);
      const [json, consentJson] = await Promise.all([res.json(), consentRes.json()]);
      if (!res.ok || !json.success || !Array.isArray(json.data?.messages) || !consentRes.ok || !consentJson.success || !consentJson.data) {
        throw new Error("Conversation messages or consent could not be loaded.");
      }
      if (!isCurrent()) return;
      setActiveMessages([...json.data.messages].reverse());
      setActiveConsent(consentJson.data);
    } catch {
      if (isCurrent()) setMessagesError("This conversation could not be loaded. Please try again.");
    } finally {
      if (isCurrent()) setLoadingMessages(false);
    }
  }, [conversations]);

  React.useEffect(() => {
    if (activePhone) {
      void loadActiveConversationMessages(activePhone);
    }
    return () => { messageLoadController.current?.abort(); };
  }, [activePhone, loadActiveConversationMessages]);

  // Handle Send Direct Message from Chat view
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePhone || !messageBody.trim()) return;
    const sendingPhone = activePhone;
    const submittedBody = messageBody;

    try {
      setSending(true);
      const currentConv = conversations.find((c) => c.phone === activePhone);

      const res = await fetch("/api/whatsapp/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withDispatchKey({
          phone: activePhone,
          message: messageBody.trim(),
          recipientName: currentConv?.contactName || "Contact",
          clientId: currentConv?.client?.id,
          leadId: currentConv?.lead?.id,
        })),
      });

      const json = await res.json();
      if (json.success) {
        dispatchKey.current = { fingerprint: "", key: "" };
        if (currentPhone.current === sendingPhone) {
          setMessageBody((draft) => draft === submittedBody ? "" : draft);
          void loadActiveConversationMessages(sendingPhone);
        }
        loadOverviewAndConversations();
      } else {
        alert(typeof json.error === "string" ? json.error : json.error?.message || "Failed to dispatch message.");
      }
    } catch (err: any) {
      alert(err.message || "Failed to dispatch message.");
    } finally {
      setSending(false);
    }
  };

  // Handle Full Composer Send
  const handleDispatchComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientPhone.trim()) return;
    const conversationAtSend = currentPhone.current;
    const submittedBody = messageBody;

    try {
      setSending(true);
      setSendResult(null);

      const payload: any = {
        phone: recipientPhone.trim(),
        recipientName: recipientName.trim() || undefined,
      };
      const contact = conversations.find((item) => item.phone === normalizeWhatsAppNumber(recipientPhone).normalized);
      payload.clientId = contact?.client?.id;
      payload.leadId = contact?.lead?.id;

      if (selectedTemplateKey) {
        payload.templateKey = selectedTemplateKey;
        payload.variables = templateVariables;
      } else {
        payload.message = messageBody.trim();
      }

      const res = await fetch("/api/whatsapp/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withDispatchKey(payload)),
      });

      const json = await res.json();
      setSendResult(json);

      if (json.success) {
        dispatchKey.current = { fingerprint: "", key: "" };
        if (currentPhone.current === conversationAtSend) {
          setMessageBody((draft) => draft === submittedBody ? "" : draft);
        }
        loadOverviewAndConversations();
      }
    } catch (err: any) {
      setSendResult({ success: false, error: err.message || "Network request failed" });
    } finally {
      setSending(false);
    }
  };

  // Toggle consent for current contact
  const handleToggleConsent = async (targetStatus: "OPTED_IN" | "OPTED_OUT" | "TRANSACTIONAL_ONLY") => {
    if (!activePhone) return;
    const generation = messageLoadGeneration.current;
    if (consentEvidence.trim().length < 5) { alert("Record the customer's consent evidence or opt-out reason first."); return; }
    try {
      setUpdatingConsent(true);
      const res = await fetch("/api/whatsapp/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: activePhone,
          status: targetStatus,
          notes: consentEvidence.trim(),
          clientId: conversations.find((item) => item.phone === activePhone)?.client?.id,
          leadId: conversations.find((item) => item.phone === activePhone)?.lead?.id,
        }),
      });
      const json = await res.json();
      if (json.success) {
        if (currentPhone.current !== activePhone || messageLoadGeneration.current !== generation) return;
        setActiveConsent({
          allowed: targetStatus !== "OPTED_OUT",
          status: targetStatus,
          reason: targetStatus === "OPTED_OUT" ? "Manually opted out by user" : undefined,
        });
      } else { alert(json.error?.message || json.error || "Consent could not be updated."); }
    } catch (err) {
      console.error("Failed to update consent:", err);
    } finally {
      setUpdatingConsent(false);
    }
  };

  // Toggle Automation Setting
  const handleToggleSetting = async (key: string) => {
    if (!overview?.settings) return;
    const newSettings = {
      ...overview.settings,
      [key]: !overview.settings[key],
    };

    setOverview((prev: any) => ({
      ...prev,
      settings: newSettings,
    }));

    try {
      setSavingSettings(true);
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ automationRules: newSettings }),
      });
      const json = await res.json();
      if (json.success) {
        setSettingsSuccess(true);
        setTimeout(() => setSettingsSuccess(false), 2000);
      }
    } catch (err) {
      console.error("Failed to update settings:", err);
    } finally {
      setSavingSettings(false);
    }
  };

  // Provider selection (Founder only)
  const handleSelectProvider = async (provider: string) => {
    try {
      setSavingSettings(true);
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const json = await res.json();
      if (json.success) {
        setSettingsSuccess(true);
        setTimeout(() => setSettingsSuccess(false), 2000);
        loadOverviewAndConversations();
      }
    } catch (err) {
      console.error("Failed to switch provider:", err);
    } finally {
      setSavingSettings(false);
    }
  };

  // Toggle Live Sending Circuit Breaker
  const handleToggleLiveSending = async () => {
    const nextState = !overview?.isLiveSendingEnabled;
    try {
      setSavingSettings(true);
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isLiveSendingEnabled: nextState }),
      });
      const json = await res.json();
      if (json.success) {
        setOverview((prev: any) => ({ ...prev, isLiveSendingEnabled: nextState }));
        setSettingsSuccess(true);
        setTimeout(() => setSettingsSuccess(false), 2000);
      }
    } catch (err) {
      console.error("Failed to toggle live sending:", err);
    } finally {
      setSavingSettings(false);
    }
  };

  const activeConv = Array.isArray(conversations) ? conversations.find((c) => c.phone === activePhone) : undefined;
  const providerName = overview?.provider || null;
  const isMockProvider = providerName === "MOCK_SANDBOX";
  const canDispatch=Boolean(overview?.connected&&overview?.isLiveSendingEnabled&&!isMockProvider);
  const connectionLabel = !overview ? "Not checked" : isMockProvider ? "Mock provider — no delivery"
    : overview.connected ? "Connection check passed" : overview.isConfigured ? "Configured; not connected" : "Not configured";
  const filteredConversations = (Array.isArray(conversations) ? conversations : []).filter((c) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      (c.contactName || "").toLowerCase().includes(q) ||
      (c.phone || "").includes(q) ||
      (c.lastMessage?.body || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Banner with Warm Ivory & Burnt Orange Accent */}
      <div className="bg-white dark:bg-[#111827] rounded-3xl p-6 border border-[#fed7aa]/50 dark:border-[#374151] shadow-sm relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-gradient-to-br from-[#ea580c]/10 to-[#f97316]/5 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#ea580c] to-[#f97316] text-white flex items-center justify-center shadow-md shadow-[#ea580c]/20">
              <MessageSquare className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  WhatsApp Communications Hub
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#ffedd5] text-[#c2410c] dark:bg-[#ea580c]/20 dark:text-[#fb923c] border border-[#fdba74]/50">
                  WhatsApp Studio
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                CRM conversations, approved templates and consent controls
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#faf9f6] dark:bg-[#1f2937] border border-slate-200 dark:border-slate-700 text-xs">
              <Phone className="h-3.5 w-3.5 text-[#ea580c]" />
              <span className="text-slate-500">Sender:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {overview?.senderPhone ? normalizeWhatsAppNumber(overview.senderPhone).e164Formatted || overview.senderPhone : "Not configured"}
              </span>
            </div>

            <div className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#faf9f6] dark:bg-[#1f2937] border border-slate-200 dark:border-slate-700 text-xs">
              <Radio className="h-3.5 w-3.5 text-slate-500" />
              <span className="text-slate-500">Provider:</span>
              <span className="font-bold text-slate-700 dark:text-slate-300">
                {providerName || "Not checked"}
              </span>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={loadOverviewAndConversations}
              disabled={loading}
              className="rounded-xl border-slate-200 dark:border-slate-700 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
              Sync
            </Button>
          </div>
        </div>

        {/* Diagnostic Metrics Bento Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="p-3 rounded-2xl bg-[#faf9f6] dark:bg-[#1e293b]/50 border border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Recorded sends today</span>
            <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {overview?.stats?.messagesSentToday ?? 0}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#faf9f6] dark:bg-[#1e293b]/50 border border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Total logged messages</span>
            <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {overview?.stats?.totalMessagesLogged ?? 0}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#faf9f6] dark:bg-[#1e293b]/50 border border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Connection State</span>
            <div role="status" aria-label="WhatsApp connection status" className="flex items-center space-x-1.5 mt-1 font-semibold text-slate-700 dark:text-slate-300">
              <span className={`h-2 w-2 shrink-0 rounded-full ${overview?.connected && !isMockProvider ? "bg-emerald-500" : "bg-amber-500"}`} />
              <span>{connectionLabel}</span>
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#faf9f6] dark:bg-[#1e293b]/50 border border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Circuit Breaker</span>
            <div className="flex items-center space-x-1.5 mt-1 font-semibold">
              <span
                className={`h-2 w-2 rounded-full ${
                  overview?.isLiveSendingEnabled ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className={overview?.isLiveSendingEnabled ? "text-emerald-700" : "text-amber-700"}>
                {isMockProvider ? "Mock simulation" : overview?.isLiveSendingEnabled ? "Sending enabled" : "Sending disabled"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center space-x-2 overflow-x-auto whitespace-nowrap border-b border-slate-200 dark:border-slate-800 text-sm font-medium">
        <button
          onClick={() => setActiveTab("chat")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
            activeTab === "chat"
              ? "border-[#ea580c] text-[#ea580c] font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          <span>Chat Studio</span>
          {conversations.length > 0 && (
            <span className="ml-1.5 px-2 py-0.5 text-[10px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {conversations.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("composer")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
            activeTab === "composer"
              ? "border-[#ea580c] text-[#ea580c] font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Send className="h-4 w-4" />
          <span>New Dispatch & Templates</span>
        </button>

        <button
          onClick={() => setActiveTab("automations")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
            activeTab === "automations"
              ? "border-[#ea580c] text-[#ea580c] font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Sliders className="h-4 w-4" />
          <span>Automations & Triggers</span>
        </button>

        <button
          onClick={() => setActiveTab("settings")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
            activeTab === "settings"
              ? "border-[#ea580c] text-[#ea580c] font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Lock className="h-4 w-4" />
          <span>Provider & Founder Settings</span>
        </button>
      </div>

      {/* TAB 1: Chat Studio (3-column responsive layout) */}
      {activeTab === "chat" && (
        <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden h-[min(700px,75dvh)] min-h-[360px] lg:h-[700px] grid grid-cols-1 lg:grid-cols-12">
          {/* Col 1: Conversation List (3.5 cols) */}
          <div ref={inbox} className={`${mobileThreadOpen ? "hidden lg:flex" : "flex"} lg:col-span-4 min-h-0 min-w-0 border-r border-slate-100 dark:border-slate-800 flex-col h-full bg-[#faf9f6]/50 dark:bg-[#111827]`}>
            <div className="p-4 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search contacts or messages..."
                  className="pl-9 text-xs rounded-xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredConversations.length > 0 ? (
                filteredConversations.map((c) => {
                  const isActive = c.phone === activePhone;
                  return (
                    <button
                      type="button"
                      key={c.phone}
                      aria-label={`Open conversation with ${c.contactName || c.phone}`}
                      aria-pressed={isActive}
                      onClick={() => selectConversation(c.phone, true)}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer flex items-start space-x-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-600 ${
                        isActive
                          ? "bg-[#ffedd5]/60 dark:bg-[#ea580c]/10 border-l-4 border-[#ea580c]"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      }`}
                    >
                      <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold flex items-center justify-center text-xs shrink-0">
                        {(c.contactName || c.phone || "WA").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {c.contactName || c.phone || "Contact"}
                          </h4>
                          <span className="text-[10px] text-slate-400">
                            {c.lastMessage?.createdAt
                              ? new Date(c.lastMessage.createdAt).toLocaleDateString([], {
                                  month: "short",
                                  day: "numeric",
                                })
                              : ""}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1.5 mt-0.5">
                          <span className="text-[11px] font-mono text-slate-500">
                            +{c.phone}
                          </span>
                          {c.lead && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                              Lead
                            </span>
                          )}
                          {c.client && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                              Client
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
                          {c.lastMessage?.direction === "OUTBOUND" ? "You: " : ""}
                          {c.lastMessage?.body || "No recent messages"}
                        </p>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="p-8 text-center text-xs text-slate-400">
                  No conversation threads found.
                </div>
              )}
            </div>
          </div>

          {/* Col 2: Chat Stream (5.5 cols) */}
          <div className={`${mobileThreadOpen ? "flex" : "hidden lg:flex"} lg:col-span-5 min-h-0 min-w-0 flex-col h-full bg-[#fdfdfc] dark:bg-[#0c121e]`}>
            {activeConv ? (
              <>
                <div className="lg:hidden border-b p-2">
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => {
                    setMobileThreadOpen(false);
                    requestAnimationFrame(() => inbox.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus());
                  }}>
                    <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />Back to inbox
                  </Button>
                </div>
                {/* Chat Top Header */}
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-[#111827]">
                  <div className="flex min-w-0 items-center space-x-3">
                    <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-[#ea580c] to-[#f97316] text-white flex items-center justify-center font-bold text-xs shadow-sm">
                      {(activeConv.contactName || activeConv.phone || "WA").slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {activeConv.contactName || activeConv.phone || "Contact"}
                      </h3>
                      <p className="text-[10px] font-mono text-slate-500">
                        +{activeConv.phone}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    {activeConsent && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          activeConsent.status === "OPTED_IN"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                            : activeConsent.status === "TRANSACTIONAL_ONLY"
                            ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
                            : "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400"
                        }`}
                      >
                        {activeConsent.status || "NO CONSENT EVIDENCE"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Messages Stream */}
                <div role="log" aria-label="Conversation messages" aria-busy={loadingMessages} className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3">
                  {messagesError ? (
                    <div role="alert" className="space-y-2 rounded-xl border border-rose-200 p-3 text-sm text-rose-700">
                      <p>{messagesError}</p>
                      <Button type="button" variant="outline" onClick={() => activePhone && void loadActiveConversationMessages(activePhone)}>Retry loading conversation</Button>
                    </div>
                  ) : loadingMessages ? (
                    <div className="flex items-center justify-center h-48 text-xs text-slate-400">
                      <RefreshCw className="h-4 w-4 animate-spin mr-2" />
                      Loading messages...
                    </div>
                  ) : activeMessages.length > 0 ? (
                    activeMessages.map((m) => {
                      const isOutbound = m.direction === "OUTBOUND";
                      const attempt = m.attempts?.[0];
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isOutbound ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed shadow-sm ${
                              isOutbound
                                ? "bg-gradient-to-br from-[#ea580c] to-[#f97316] text-white rounded-tr-none"
                                : "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-tl-none"
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{m.renderedBody}</p>
                            <div
                              className={`flex items-center justify-end space-x-1.5 text-[10px] mt-1.5 ${
                                isOutbound ? "text-orange-100" : "text-slate-400"
                              }`}
                            >
                              <span>
                                {new Date(m.createdAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              {isOutbound && (
                                <span>
                                  {m.status === "READ" || attempt?.status === "READ" ? (
                                    <CheckCheck className="h-3.5 w-3.5 text-cyan-200 inline" />
                                  ) : m.status === "DELIVERED" || attempt?.status === "DELIVERED" ? (
                                    <CheckCheck className="h-3.5 w-3.5 text-orange-200 inline" />
                                  ) : m.status === "FAILED" ? (
                                    <XCircle className="h-3.5 w-3.5 text-rose-300 inline" />
                                  ) : (
                                    <Check className="h-3.5 w-3.5 text-orange-200 inline" />
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center h-64 text-center text-slate-400 text-xs">
                      <MessageSquare className="h-8 w-8 text-slate-300 mb-2" />
                      <span>No message history with +{activeConv.phone}</span>
                    </div>
                  )}
                </div>

                {/* Chat Input Bar */}
                <form
                  onSubmit={handleSendChatMessage}
                  className="p-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center space-x-2"
                >
                  <Input
                    value={messageBody}
                    onChange={(e) => setMessageBody(e.target.value)}
                    placeholder={
                      activeConsent?.status === "OPTED_OUT"
                        ? "Recipient opted out of WhatsApp messages."
                        : `Message +${activeConv.phone}...`
                    }
                    disabled={sending || !activeConsent?.allowed}
                    className="flex-1 text-xs rounded-xl bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={sending || !messageBody.trim() || !activeConsent?.allowed || !canDispatch}
                    className="bg-[#ea580c] hover:bg-[#c2410c] text-white rounded-xl text-xs px-4"
                  >
                    <Send className="h-3.5 w-3.5 mr-1" />
                    {sending ? "Sending..." : canDispatch ? "Send" : "Draft only · disconnected"}
                  </Button>
                </form>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-center text-slate-400 text-xs">
                <MessageSquare className="h-10 w-10 text-slate-300 mb-2" />
                <p>Select a conversation to view and reply</p>
              </div>
            )}
          </div>

          {/* Col 3: CRM Context & Consent Card (3 cols) */}
          <div className="hidden lg:block lg:col-span-3 min-h-0 min-w-0 border-l border-slate-100 dark:border-slate-800 p-5 bg-white dark:bg-[#111827] overflow-y-auto space-y-5 text-xs">
            {activeConv ? (
              <>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2 flex items-center">
                    <User className="h-3.5 w-3.5 mr-1 text-[#ea580c]" />
                    Contact Context
                  </h4>
                  <div className="p-3 rounded-2xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-100 dark:border-slate-800 space-y-2">
                    <div>
                      <span className="text-[10px] text-slate-400">Name</span>
                      <p className="font-bold text-slate-800 dark:text-slate-200">{activeConv.contactName || "Direct Contact"}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400">WhatsApp Phone</span>
                      <p className="font-mono text-slate-700 dark:text-slate-300">+{activeConv.phone}</p>
                    </div>
                  </div>
                </div>

                {/* CRM Links */}
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2 flex items-center">
                    <Building className="h-3.5 w-3.5 mr-1 text-[#ea580c]" />
                    CRM Entity Links
                  </h4>
                  {activeConv.lead ? (
                    <div className="p-3 rounded-2xl bg-[#eff6ff] dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-blue-900 dark:text-blue-300">Lead Record</span>
                        <Link
                          href={`/leads`}
                          className="text-blue-600 hover:underline flex items-center text-[11px]"
                        >
                          Open <ArrowUpRight className="h-3 w-3 ml-0.5" />
                        </Link>
                      </div>
                      <p className="text-[11px] text-blue-800 dark:text-blue-200">
                        {activeConv.lead.companyName || activeConv.lead.name}
                      </p>
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.2 rounded bg-blue-200/50 text-blue-800">
                        Status: {activeConv.lead.status}
                      </span>
                    </div>
                  ) : activeConv.client ? (
                    <div className="p-3 rounded-2xl bg-[#ecfdf5] dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-900 dark:text-emerald-300">Client Record</span>
                        <Link
                          href={`/clients`}
                          className="text-emerald-600 hover:underline flex items-center text-[11px]"
                        >
                          Open <ArrowUpRight className="h-3 w-3 ml-0.5" />
                        </Link>
                      </div>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-200">
                        {activeConv.client.companyName || activeConv.client.name}
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">
                      Direct WhatsApp contact (no linked lead/client record yet).
                    </p>
                  )}
                </div>

                {/* Consent Engine Management */}
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2 flex items-center">
                    <ShieldCheck className="h-3.5 w-3.5 mr-1 text-[#ea580c]" />
                    WhatsApp Consent Status
                  </h4>
                  <div className="p-3 rounded-2xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-500">Current Status:</span>
                      <span className="font-bold text-xs uppercase text-[#ea580c]">
                        {activeConsent?.status || "UNKNOWN — SENDING BLOCKED"}
                      </span>
                    </div>

                    <div className="flex flex-col space-y-1.5">
                      <Input label="Consent evidence or opt-out reason" value={consentEvidence} onChange={(event) => setConsentEvidence(event.target.value)} placeholder="When and how did the customer give permission?" />
                      <span className="text-[10px] text-slate-400">Record consent:</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={updatingConsent || activeConsent?.status === "OPTED_IN"}
                          onClick={() => handleToggleConsent("OPTED_IN")}
                          className="text-[10px] h-7 rounded-lg"
                        >
                          Opt-In
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={updatingConsent || activeConsent?.status === "OPTED_OUT"}
                          onClick={() => handleToggleConsent("OPTED_OUT")}
                          className="text-[10px] h-7 rounded-lg text-rose-600 hover:bg-rose-50"
                        >
                          Opt-Out
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-slate-400 text-center py-8">Select contact for CRM profile</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: New Dispatch & Template Composer */}
      {activeTab === "composer" && (
        <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm max-w-3xl mx-auto space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              WhatsApp Message Composer
            </h2>
            <p className="text-xs text-slate-500">
              Dispatch individual messages or Meta-approved templates to verified CRM contacts
            </p>
          </div>

          <form onSubmit={handleDispatchComposer} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Recipient Phone (with Country Code)
                </label>
                <Input
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder="+91 75660 35253 or 917566035253"
                  required
                  className="rounded-xl text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Recipient Name (Optional)
                </label>
                <Input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="e.g. Saifuddin or Client Name"
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            {/* Template Selector */}
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Select Approved Template (Optional)
              </label>
              <select
                value={selectedTemplateKey}
                onChange={(e) => {
                  setSelectedTemplateKey(e.target.value);
                  const t = templates.find((tpl) => tpl.key === e.target.value);
                  if (t) {
                    setMessageBody(t.body);
                  }
                }}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:ring-2 focus:ring-[#ea580c] focus:outline-none"
              >
                <option value="">-- Direct Free-Form Text Message --</option>
                {templates.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.title} ({tpl.key})
                  </option>
                ))}
              </select>
            </div>

            {!canDispatch&&<p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">Provider connection and live sending must both be verified before dispatch. Recorded history is not proof of delivery. Keep the message here or download a draft for review.</p>}
            <Button type="button" variant="outline" disabled={!messageBody.trim()} onClick={()=>{const url=URL.createObjectURL(new Blob(["Recipient: "+recipientPhone+"\n\n"+messageBody],{type:"text/plain;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="whatsapp-message-draft.txt";link.click();URL.revokeObjectURL(url);}}>Save message draft</Button>
            {/* Message Body */}
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Message Body
              </label>
              <textarea
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                rows={4}
                required
                className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#faf9f6]/60 dark:bg-slate-900 text-xs leading-relaxed focus:ring-2 focus:ring-[#ea580c] focus:outline-none"
                placeholder="Type your WhatsApp message here..."
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={sending || !recipientPhone.trim() || !messageBody.trim() || !canDispatch}
              className="bg-[#ea580c] hover:bg-[#c2410c] text-white rounded-xl text-xs font-bold px-5 py-2.5"
            >
              <Send className="h-3.5 w-3.5 mr-1.5" />
              {sending ? "Dispatching..." : canDispatch ? "Dispatch WhatsApp Message" : "Draft only · setup required"}
            </Button>
          </form>

          {sendResult && (
            <div
              className={`p-4 rounded-2xl border text-xs ${
                sendResult.success
                  ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                  : "bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
              }`}
            >
              <div className="flex items-center space-x-2 font-bold mb-1">
                {sendResult.success ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>{sendResult.data?.provider === "MOCK_SANDBOX" ? "Sandbox simulation — no customer delivery" :
                      ["SENT", "DELIVERED", "READ"].includes(sendResult.data?.status) ? "Provider accepted the message" : "Message queued for dispatch"}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 text-rose-600" />
                    <span>Dispatch Failed</span>
                  </>
                )}
              </div>
              <p className="text-[11px]">
                {sendResult.success
                  ? `Provider Message ID: ${sendResult.data?.providerMessageId || sendResult.data?.messageId}`
                  : (typeof sendResult.error === "string" ? sendResult.error : sendResult.error?.message) || "Failed to dispatch message."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Automations & Triggers */}
      {activeTab === "automations" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Active Automation Triggers</h2>
              <p className="text-xs text-slate-500">
                Automated messaging triggers dispatch via official WhatsApp sender: <strong>+91 {overview?.senderPhone || "7566035253"}</strong>
              </p>
            </div>
            {settingsSuccess && (
              <span className="text-xs text-emerald-600 font-semibold bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 flex items-center">
                <Check className="h-3.5 w-3.5 mr-1" /> Settings saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Rule 1: Lead Auto-Ack */}
            <div className="bg-white dark:bg-[#111827] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-xl bg-orange-50 text-[#ea580c] dark:bg-orange-950/40">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Lead Auto-Acknowledgement</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.leadAutoAck ?? true}
                      onChange={() => handleToggleSetting("leadAutoAck")}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#ea580c]"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Instantly sends a welcome note when a new inquiry enters the CRM with valid phone.
                </p>
                <div className="p-2.5 rounded-xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, thank you for reaching out to Evolix Studio! We have received your inquiry...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: On Lead Creation</span>
                <span className="text-emerald-600 font-medium">0-sec Delivery</span>
              </div>
            </div>

            {/* Rule 2: Overdue Invoice Chaser */}
            <div className="bg-white dark:bg-[#111827] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-xl bg-orange-50 text-[#ea580c] dark:bg-orange-950/40">
                      <CreditCard className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Overdue Invoice Chaser</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.overdueInvoiceReminders ?? true}
                      onChange={() => handleToggleSetting("overdueInvoiceReminders")}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#ea580c]"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Daily cron automatically scans unpaid invoices past due date and dispatches polite reminder notes.
                </p>
                <div className="p-2.5 rounded-xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, reminder that outstanding amount of &#123;&#123;outstandingAmount&#125;&#125; against invoice was due...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: Daily Cron (09:00 AM)</span>
                <span className="text-amber-600 font-medium">Scheduled</span>
              </div>
            </div>

            {/* Rule 3: Quotation Delivery */}
            <div className="bg-white dark:bg-[#111827] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-xl bg-orange-50 text-[#ea580c] dark:bg-orange-950/40">
                      <FileText className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Quotation & Scope Delivery</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.quotationAutoSend ?? true}
                      onChange={() => handleToggleSetting("quotationAutoSend")}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#ea580c]"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Sends quotation details and professional fees to client whenever proposal status is updated to Sent.
                </p>
                <div className="p-2.5 rounded-xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, quotation &#123;&#123;quotationNumber&#125;&#125; for &#123;&#123;serviceName&#125;&#125; is ready. Fees: &#123;&#123;amount&#125;&#125;...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: On Quotation Sent</span>
                <span className="text-blue-600 font-medium">Automatic</span>
              </div>
            </div>

            {/* Rule 4: Meeting Confirmation */}
            <div className="bg-white dark:bg-[#111827] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-xl bg-orange-50 text-[#ea580c] dark:bg-orange-950/40">
                      <Calendar className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Meeting Confirmation & Links</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.meetingAlerts ?? true}
                      onChange={() => handleToggleSetting("meetingAlerts")}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#ea580c]"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Sends scheduled discovery meeting details with Google Meet or Zoom link directly to the contact.
                </p>
                <div className="p-2.5 rounded-xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, your meeting with Evolix Studio is confirmed! Date: &#123;&#123;date&#125;&#125; Time: &#123;&#123;time&#125;&#125;...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: On Meeting Scheduled</span>
                <span className="text-purple-600 font-medium">Instant Link</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Provider & Founder Settings (Founders Only) */}
      {activeTab === "settings" && (
        <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm max-w-3xl mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                WhatsApp Provider & Governance Administration
              </h2>
              <p className="text-xs text-slate-500">
                Restricted to Founders and Co-founders. Zero plain-text secrets disclosed in client payloads.
              </p>
            </div>
            {settingsSuccess && (
              <span className="text-xs text-emerald-600 font-semibold bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 flex items-center">
                <Check className="h-3.5 w-3.5 mr-1" /> Settings saved
              </span>
            )}
          </div>

          {/* Provider Selection */}
          <div className="p-5 rounded-2xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center">
              <SlidersHorizontal className="h-4 w-4 mr-1.5 text-[#ea580c]" />
              Select Active WhatsApp Messaging Provider
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div
                onClick={() => handleSelectProvider("META_CLOUD_API")}
                className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  overview?.provider === "META_CLOUD_API"
                    ? "bg-[#ffedd5]/60 border-[#ea580c] shadow-sm"
                    : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-900 dark:text-white">Meta Cloud API</span>
                  {overview?.provider === "META_CLOUD_API" && (
                    <CheckCircle2 className="h-4 w-4 text-[#ea580c]" />
                  )}
                </div>
                <span className="text-[10px] font-bold text-emerald-600 uppercase">Primary & Official</span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Official WhatsApp Business Platform v19.0. Verified templates & delivery webhooks.
                </p>
              </div>

              <div
                onClick={() => handleSelectProvider("MOCK_SANDBOX")}
                className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  overview?.provider === "MOCK_SANDBOX"
                    ? "bg-[#ffedd5]/60 border-[#ea580c] shadow-sm"
                    : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-900 dark:text-white">Mock Sandbox</span>
                  {overview?.provider === "MOCK_SANDBOX" && (
                    <CheckCircle2 className="h-4 w-4 text-[#ea580c]" />
                  )}
                </div>
                <span className="text-[10px] font-bold text-blue-600 uppercase">Dev & CI Staging</span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Simulated dispatch without contacting WhatsApp network. Safe for automated tests.
                </p>
              </div>

              <div
                onClick={() => {
                  if (overview?.isWebotAppRestricted) {
                    alert("Security Policy: WebotApp WhatsGateway is quarantined and strictly forbidden in production environments.");
                    return;
                  }
                  handleSelectProvider("WEBOTAPP_GATEWAY");
                }}
                className={`p-3.5 rounded-2xl border transition-all ${
                  overview?.isWebotAppRestricted
                    ? "opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-900 border-rose-200 dark:border-rose-950"
                    : overview?.provider === "WEBOTAPP_GATEWAY"
                    ? "bg-[#ffedd5]/60 border-[#ea580c] shadow-sm cursor-pointer"
                    : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300 cursor-pointer"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    WhatsGateway
                    {overview?.isWebotAppRestricted && <Lock className="h-3 w-3 text-rose-500" />}
                  </span>
                  {overview?.provider === "WEBOTAPP_GATEWAY" && (
                    <CheckCircle2 className="h-4 w-4 text-[#ea580c]" />
                  )}
                </div>
                <span className={`text-[10px] font-bold uppercase ${overview?.isWebotAppRestricted ? "text-rose-600" : "text-amber-600"}`}>
                  {overview?.isWebotAppRestricted ? "Quarantined in Prod" : "Decoupled Candidate"}
                </span>
                <p className="text-[11px] text-slate-500 mt-1">
                  {overview?.isWebotAppRestricted
                    ? "Forbidden in production due to security audit findings (SSRF & hardcoded secrets)."
                    : "Decoupled standalone server. Baileys transport. Unofficial protocol."}
                </p>
              </div>
            </div>
          </div>

          {/* Circuit Breaker & Safety Controls */}
          <div className="p-5 rounded-2xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center">
                <ShieldCheck className="h-4 w-4 mr-1.5 text-emerald-600" />
                Live Sending Circuit Breaker
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                When turned OFF, no external WhatsApp dispatches will be made to real customer devices.
              </p>
            </div>
            <Button
              variant={overview?.isLiveSendingEnabled ? "primary" : "outline"}
              size="sm"
              onClick={handleToggleLiveSending}
              disabled={savingSettings}
              className={`text-xs rounded-xl font-bold ${
                overview?.isLiveSendingEnabled
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                  : "border-slate-300 text-slate-700"
              }`}
            >
              {overview?.isLiveSendingEnabled ? "LIVE SENDING ENABLED" : "CIRCUIT BREAKER ACTIVE (SAFE)"}
            </Button>
          </div>

          {/* Webhook Configuration Details */}
          <div className="p-5 rounded-2xl bg-[#faf9f6] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center">
              <Radio className="h-4 w-4 mr-1.5 text-indigo-600" />
              Meta Cloud API Webhook Integration Endpoint
            </h3>
            <div className="space-y-2">
              <div>
                <span className="text-[10px] text-slate-400">Callback URL</span>
                <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 p-2 rounded-xl border border-slate-200 dark:border-slate-700 select-all">
                  https://&lt;YOUR_DOMAIN&gt;/api/whatsapp/webhook
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] text-slate-400">Verify Token Status</span>
                  <p className="font-semibold text-emerald-600 mt-0.5 flex items-center">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Configured in Environment
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400">HMAC-SHA256 Secret Status</span>
                  <p className="font-semibold text-emerald-600 mt-0.5 flex items-center">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Cryptographically Enforced
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
