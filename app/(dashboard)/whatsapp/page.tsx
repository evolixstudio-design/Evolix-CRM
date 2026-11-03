"use client";

import * as React from "react";
import {
  MessageSquare,
  Zap,
  QrCode,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Sliders,
  Check,
  AlertTriangle,
  FileText,
  Users,
  CreditCard,
  Calendar,
  Sparkles,
  Phone,
  ShieldCheck,
  Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function WhatsAppAutomationHubPage() {
  const [activeTab, setActiveTab] = React.useState<"automations" | "pairing" | "test" | "logs">("automations");
  const [loading, setLoading] = React.useState(true);
  const [overview, setOverview] = React.useState<any>(null);
  const [qrCodeData, setQrCodeData] = React.useState<string | null>(null);
  const [qrLoading, setQrLoading] = React.useState(false);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [saveSuccess, setSaveSuccess] = React.useState(false);

  // Test sender state
  const [testPhone, setTestPhone] = React.useState("+91 75660 35253");
  const [testMessage, setTestMessage] = React.useState("Hello! This is a test automation message from Evolix Studio WhatsApp Gateway (+91 75660 35253).");
  const [testSending, setTestSending] = React.useState(false);
  const [testResult, setTestResult] = React.useState<any>(null);
  const [qrError, setQrError] = React.useState<string | null>(null);

  // Custom sender phone state
  const [customSenderPhone, setCustomSenderPhone] = React.useState("7566035253");
  const [savingSenderPhone, setSavingSenderPhone] = React.useState(false);

  // Fetch overview data
  const loadOverview = React.useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/whatsapp/overview");
      const json = await res.json();
      if (json.success && json.data) {
        setOverview(json.data);
        if (json.data.senderPhone) {
          setCustomSenderPhone(json.data.senderPhone);
        }
      }
    } catch (err) {
      console.error("Failed to load WhatsApp overview:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Load QR code
  const loadQRCode = async () => {
    try {
      setQrLoading(true);
      setQrError(null);
      const res = await fetch("/api/whatsapp/qrcode");
      const json = await res.json();
      if (json.data?.qrcode) {
        setQrCodeData(json.data.qrcode);
      }
      if (!json.success && json.error) {
        setQrError(json.error);
      }
    } catch (err: any) {
      console.error("Failed to load QR code:", err);
      setQrError(err.message || "Failed to fetch pairing QR code");
    } finally {
      setQrLoading(false);
    }
  };

  React.useEffect(() => {
    if (activeTab === "pairing") {
      loadQRCode();
    }
  }, [activeTab]);

  // Toggle automation rule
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
        body: JSON.stringify(newSettings),
      });
      const json = await res.json();
      if (json.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      }
    } catch (err) {
      console.error("Failed to update settings:", err);
    } finally {
      setSavingSettings(false);
    }
  };

  // Save custom sender phone number directly from CRM UI
  const handleSaveSenderPhone = async () => {
    if (!customSenderPhone.trim()) return;
    try {
      setSavingSenderPhone(true);
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderPhone: customSenderPhone }),
      });
      const json = await res.json();
      if (json.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
        loadOverview();
        loadQRCode();
      }
    } catch (err) {
      console.error("Failed to update sender phone:", err);
    } finally {
      setSavingSenderPhone(false);
    }
  };

  // Dispatch test message
  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim() || !testMessage.trim()) return;

    try {
      setTestSending(true);
      setTestResult(null);

      const res = await fetch("/api/whatsapp/test-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: testPhone,
          message: testMessage,
          recipientName: "Test Recipient",
        }),
      });

      const json = await res.json();
      setTestResult(json);
      loadOverview();
    } catch (err: any) {
      setTestResult({ success: false, error: err.message || "Network request failed" });
    } finally {
      setTestSending(false);
    }
  };

  const senderNumber = overview?.senderPhone || "9098173239";
  const isConnected = overview?.connected;
  const isConfigured = overview?.isConfigured;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#0d1b2a] via-[#1b263b] to-[#1e3452] rounded-2xl p-6 text-white border border-[#2b4263] shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-3 mb-2">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <MessageSquare className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">WhatsApp Automation Hub</h1>
                <p className="text-xs text-slate-300">
                  Autonomous messaging engine powered by Evolution Go (whatsmeow)
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-3 text-xs">
              <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900/60 border border-slate-700">
                <Phone className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-slate-400">Official Sender:</span>
                <span className="font-bold text-emerald-300 tracking-wide">+91 {senderNumber}</span>
              </div>
              <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900/60 border border-slate-700">
                <Radio className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-slate-400">Instance:</span>
                <span className="font-mono text-indigo-200">{overview?.instanceName || `evolix_${senderNumber}`}</span>
              </div>
              <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900/60 border border-slate-700">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isConnected ? "bg-emerald-400 animate-pulse" : isConfigured ? "bg-amber-400" : "bg-rose-400"
                  }`}
                />
                <span className="font-medium text-slate-200">
                  {isConnected
                    ? "Live & Connected"
                    : isConfigured
                    ? "Gateway Online (Pairing Required)"
                    : "Manual Fallback Mode"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={loadOverview}
              disabled={loading}
              className="border-slate-600 text-white bg-white/5 hover:bg-white/10 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              Sync Status
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setActiveTab("pairing")}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md"
            >
              <QrCode className="h-3.5 w-3.5 mr-1.5" />
              Pair Phone
            </Button>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#122238] p-4 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs mb-1">
            <span>Messages Sent Today</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">
            {overview?.stats?.messagesSentToday ?? 0}
          </p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 flex items-center">
            <CheckCircle2 className="h-3 w-3 mr-1" /> Automated 0-sec delivery
          </p>
        </div>

        <div className="bg-white dark:bg-[#122238] p-4 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs mb-1">
            <span>Total Logged Dispatches</span>
            <FileText className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">
            {overview?.stats?.totalMessagesLogged ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Audit tracked in ActivityLog</p>
        </div>

        <div className="bg-white dark:bg-[#122238] p-4 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs mb-1">
            <span>Active Automation Rules</span>
            <Sliders className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">
            {overview?.settings
              ? Object.values(overview.settings).filter((v) => v === true).length
              : 6}{" "}
            / 6
          </p>
          <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-1">All core triggers active</p>
        </div>

        <div className="bg-white dark:bg-[#122238] p-4 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs mb-1">
            <span>Gateway Protocol</span>
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-base font-bold text-slate-900 dark:text-white">Evolution Go Engine</p>
          <p className="text-[11px] text-slate-400 mt-1">whatsmeow (High Concurrency)</p>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center border-b border-slate-200 dark:border-[#1e3452] space-x-2 text-sm font-medium">
        <button
          onClick={() => setActiveTab("automations")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-colors ${
            activeTab === "automations"
              ? "border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Sliders className="h-4 w-4" />
          <span>Automation Rules & Settings</span>
        </button>

        <button
          onClick={() => setActiveTab("pairing")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-colors ${
            activeTab === "pairing"
              ? "border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <QrCode className="h-4 w-4" />
          <span>Device Pairing (+91 {senderNumber})</span>
        </button>

        <button
          onClick={() => setActiveTab("test")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-colors ${
            activeTab === "test"
              ? "border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <Send className="h-4 w-4" />
          <span>Direct Test Dispatcher</span>
        </button>

        <button
          onClick={() => setActiveTab("logs")}
          className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition-colors ${
            activeTab === "logs"
              ? "border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Message Logs & Audit</span>
        </button>
      </div>

      {/* Tab 1: Automation Rules & Settings */}
      {activeTab === "automations" && (
        <div className="space-y-6">
          {/* Official Sender Configuration Card */}
          <div className="bg-white dark:bg-[#122238] p-5 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                  <Phone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Official Sender WhatsApp Number</h3>
                  <p className="text-xs text-slate-500">
                    Change your business number directly from the CRM without editing any code.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={customSenderPhone}
                  onChange={(e) => setCustomSenderPhone(e.target.value)}
                  placeholder="+91 75660 35253"
                  className="w-48 text-xs font-mono"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveSenderPhone}
                  disabled={savingSenderPhone}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5 mr-1" />
                  {savingSenderPhone ? "Updating..." : "Save Number"}
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Active Automation Triggers</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All messages will automatically dispatch from official WhatsApp sender: <strong>+91 {senderNumber}</strong>
              </p>
            </div>
            {saveSuccess && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center font-semibold bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1 rounded-full border border-emerald-200">
                <Check className="h-3.5 w-3.5 mr-1" /> Settings saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Rule 1: Lead Auto-Ack */}
            <div className="bg-white dark:bg-[#122238] p-5 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-900 dark:text-white">Lead Auto-Acknowledgement</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.leadAutoAck ?? true}
                      onChange={() => handleToggleSetting("leadAutoAck")}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                  Instantly sends a personalized welcome message whenever a new inquiry or lead is recorded in the CRM.
                </p>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, thank you for reaching out to Evolix Studio! We have received your inquiry regarding &#123;&#123;serviceName&#125;&#125;...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: On Lead Creation</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">0-sec Latency</span>
              </div>
            </div>

            {/* Rule 2: Overdue Payment Reminders */}
            <div className="bg-white dark:bg-[#122238] p-5 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
                      <CreditCard className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-900 dark:text-white">Overdue Invoice Chaser</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.overdueInvoiceReminders ?? true}
                      onChange={() => handleToggleSetting("overdueInvoiceReminders")}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                  Daily cron automatically scans unpaid invoices past due date and dispatches polite reminder notes with balance amount.
                </p>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, reminder that outstanding amount of &#123;&#123;outstandingAmount&#125;&#125; against invoice &#123;&#123;invoiceNumber&#125;&#125; was due...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: Daily Cron Job (09:00 AM)</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium">Scheduled Run</span>
              </div>
            </div>

            {/* Rule 3: Quotation Delivery */}
            <div className="bg-white dark:bg-[#122238] p-5 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                      <FileText className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-900 dark:text-white">Quotation & Scope Delivery</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.quotationAutoSend ?? true}
                      onChange={() => handleToggleSetting("quotationAutoSend")}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                  Sends quotation details and professional fees to the client whenever a proposal status is updated to &quot;Sent&quot;.
                </p>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, quotation &#123;&#123;quotationNumber&#125;&#125; for &#123;&#123;serviceName&#125;&#125; is ready. Fees: &#123;&#123;amount&#125;&#125; (valid until &#123;&#123;validUntil&#125;&#125;)...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: On Quotation Sent</span>
                <span className="text-blue-600 dark:text-blue-400 font-medium">Auto-PDF/Text</span>
              </div>
            </div>

            {/* Rule 4: Meeting Confirmations */}
            <div className="bg-white dark:bg-[#122238] p-5 rounded-xl border border-slate-200 dark:border-[#1e3452] shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
                      <Calendar className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-900 dark:text-white">Meeting Confirmation & Links</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overview?.settings?.meetingAlerts ?? true}
                      onChange={() => handleToggleSetting("meetingAlerts")}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                  Sends scheduled discovery & client meeting details with Google Meet or Zoom link directly to the contact.
                </p>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  &quot;Hello &#123;&#123;contactName&#125;&#125;, your meeting with Evolix Studio is confirmed! Date: &#123;&#123;date&#125;&#125; Time: &#123;&#123;time&#125;&#125; Link: &#123;&#123;link&#125;&#125;...&quot;
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Trigger: On Meeting Scheduled</span>
                <span className="text-purple-600 dark:text-purple-400 font-medium">Instant Meet Link</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Device Pairing & QR Code */}
      {activeTab === "pairing" && (
        <div className="bg-white dark:bg-[#122238] rounded-xl border border-slate-200 dark:border-[#1e3452] p-6 shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div>
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-xs font-semibold mb-3 border border-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Device Pairing (+91 {senderNumber})</span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
                Connect Your WhatsApp Device
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
                Pair the Evolix WhatsApp number <strong>(+91 {senderNumber})</strong> with the Evolution Go gateway to enable 100% automated background messaging.
              </p>

              <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
                <div className="flex items-start space-x-3">
                  <span className="flex-shrink-0 h-5 w-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold flex items-center justify-center text-[11px]">
                    1
                  </span>
                  <span>Open WhatsApp on your phone (+91 {senderNumber}).</span>
                </div>
                <div className="flex items-start space-x-3">
                  <span className="flex-shrink-0 h-5 w-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold flex items-center justify-center text-[11px]">
                    2
                  </span>
                  <span>Tap <strong>Settings / Menu (⋮)</strong> &gt; <strong>Linked Devices</strong>.</span>
                </div>
                <div className="flex items-start space-x-3">
                  <span className="flex-shrink-0 h-5 w-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold flex items-center justify-center text-[11px]">
                    3
                  </span>
                  <span>Tap <strong>Link a Device</strong> and point your camera at the QR code on the right.</span>
                </div>
              </div>

              <div className="mt-8 flex items-center space-x-3">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={loadQRCode}
                  disabled={qrLoading}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${qrLoading ? "animate-spin" : ""}`} />
                  Refresh QR Code
                </Button>
                <span className="text-[11px] text-slate-400">
                  QR codes cycle every 30 seconds for security.
                </span>
              </div>
            </div>

            {/* QR Code Frame */}
            <div className="flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 min-h-[320px]">
              {isConnected ? (
                <div className="text-center py-8">
                  <div className="h-16 w-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    WhatsApp Session Active
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Connected to +91 {senderNumber}
                  </p>
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-2">
                    Automations are fully operational.
                  </p>
                </div>
              ) : qrLoading ? (
                <div className="text-center py-12">
                  <RefreshCw className="h-10 w-10 mx-auto text-emerald-500 animate-spin mb-3" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Generating Pairing QR Code...
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Connecting to Evolution Go engine (+91 {senderNumber})
                  </p>
                </div>
              ) : qrCodeData ? (
                <div className="text-center">
                  <div className="bg-white p-4 rounded-xl shadow-md border border-slate-200 inline-block">
                    <img src={qrCodeData} alt="WhatsApp QR Code" className="w-56 h-56 object-contain" />
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-3">
                    Scan with WhatsApp on +91 {senderNumber}
                  </p>
                  {qrError && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1 max-w-xs">
                      {qrError}
                    </p>
                  )}
                </div>
              ) : (
                <div className="text-center py-6 px-4 text-slate-400 text-xs max-w-sm">
                  <div className="h-12 w-12 mx-auto mb-3 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <h3 className="font-bold text-sm text-slate-800 dark:text-slate-200 mb-1">
                    Evolution Go Gateway Offline
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-4">
                    The background engine is not running on <code className="text-amber-500 font-mono">http://localhost:8080</code>.
                    Start the gateway container to generate WhatsApp Multi-Device session keys.
                  </p>
                  
                  <div className="p-3 bg-slate-900 text-slate-200 rounded-lg text-left font-mono text-[10px] mb-4 overflow-x-auto">
                    <span className="text-slate-500"># Run with Docker:</span><br/>
                    docker run -d -p 8080:8080 evoapicloud/evolution-go
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadQRCode}
                    disabled={qrLoading}
                    className="text-xs"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${qrLoading ? "animate-spin" : ""}`} /> Check Connection Again
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Direct Test Dispatcher */}
      {activeTab === "test" && (
        <div className="bg-white dark:bg-[#122238] rounded-xl border border-slate-200 dark:border-[#1e3452] p-6 shadow-sm max-w-3xl">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Direct Multi-Number Test Dispatcher
            </h2>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200">
              International Multi-Country Ready
            </span>
          </div>
          <p className="text-xs text-slate-500 mb-4 leading-relaxed">
            Send test messages to one or multiple recipients simultaneously from official sender <strong>+91 {senderNumber}</strong>.
            Separate multiple numbers with commas. <strong>Country code is required</strong> for international destinations (e.g. <code className="text-emerald-600 font-mono font-bold">+91</code> for India, <code className="text-emerald-600 font-mono font-bold">+965</code> for Kuwait, <code className="text-emerald-600 font-mono font-bold">+971</code> for UAE).
          </p>

          <form onSubmit={handleSendTestMessage} className="space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-300">
                  Recipient Number(s) <span className="text-slate-400 font-normal">(Comma-separated with Country Code)</span>
                </label>
                <div className="flex items-center space-x-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTestPhone("+91 75660 35253")}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    My Number
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setTestPhone("+91 75660 35253, +965 98765432")}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    India + Kuwait Example
                  </button>
                </div>
              </div>
              <textarea
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+91 75660 35253, +965 98765432, +971 50 123 4567"
                rows={2}
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                required
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Tip: Enter multiple numbers separated by commas (e.g. <code className="font-mono text-slate-500">+917566035253, +96598765432</code>).
              </p>
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Test Message Content
              </label>
              <textarea
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                rows={4}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 font-sans text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none leading-relaxed"
                required
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={testSending}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
            >
              <Send className="h-3.5 w-3.5 mr-1.5" />
              {testSending ? "Dispatching to Recipients..." : "Dispatch Message(s)"}
            </Button>
          </form>

          {/* Delivery Results Audit */}
          {testResult && (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="font-bold text-xs text-slate-800 dark:text-slate-200">
                  Delivery Report ({testResult.data?.sentCount || 0} Sent / {testResult.data?.totalRecipients || 1} Total)
                </span>
                {testResult.success ? (
                  <span className="text-[11px] font-bold text-emerald-600 flex items-center">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> All Delivered
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-amber-600 flex items-center">
                    <AlertTriangle className="h-3.5 w-3.5 mr-1" /> Partial or Failed
                  </span>
                )}
              </div>

              {testResult.data?.results && testResult.data.results.length > 0 ? (
                <div className="space-y-2">
                  {testResult.data.results.map((res: any, idx: number) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                        res.success
                          ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800"
                          : "bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800"
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        {res.success ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                        )}
                        <div>
                          <span className="font-bold font-mono text-slate-900 dark:text-white">
                            {res.phone}
                          </span>
                          {res.normalized && res.normalized !== res.phone && (
                            <span className="text-[10px] text-slate-400 ml-1.5 font-mono">
                              (Target: +{res.normalized})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right">
                        {res.success ? (
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                            Dispatched (ID: {res.messageId || "Delivered"})
                          </span>
                        ) : (
                          <span className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                            {res.error || "Failed"}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-lg border text-xs">
                  {testResult.success ? (
                    <div className="text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded flex items-center space-x-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Dispatched successfully!</span>
                    </div>
                  ) : (
                    <div className="text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 p-2 rounded flex items-center space-x-2">
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span>{testResult.error || "Failed to dispatch test message."}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Message Logs & Audit Feed */}
      {activeTab === "logs" && (
        <div className="bg-white dark:bg-[#122238] rounded-xl border border-slate-200 dark:border-[#1e3452] p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent WhatsApp Dispatches</h2>
              <p className="text-xs text-slate-500">Live communication audit trail</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={loadOverview}
              className="text-xs"
            >
              <RefreshCw className="h-3 w-3 mr-1" /> Refresh
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="pb-3">Recipient</th>
                  <th className="pb-3">Phone</th>
                  <th className="pb-3">Template / Content</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3">Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                {overview?.recentLogs && overview.recentLogs.length > 0 ? (
                  overview.recentLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 font-semibold">{log.recipientName}</td>
                      <td className="py-3 font-mono text-[11px]">{log.recipientPhone || "—"}</td>
                      <td className="py-3 max-w-xs truncate text-slate-600 dark:text-slate-400">
                        {log.template?.title || log.renderedBody}
                      </td>
                      <td className="py-3">
                        <span className="inline-flex items-center text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                          {log.status === "SENT_MANUAL" ? "Dispatched" : log.status}
                        </span>
                      </td>
                      <td className="py-3 text-[11px] text-slate-400">
                        {new Date(log.createdAt).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-slate-400">
                      No WhatsApp messages logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
