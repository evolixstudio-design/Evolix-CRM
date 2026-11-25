"use client";

import * as React from "react";
import {
  Radio,
  Plus,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Power,
  Shield,
  Clock,
  User,
  History,
  AlertTriangle,
  X,
  Smartphone,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { NfcTagItem, NfcScanLogItem } from "@/types/nfc";
import { formatDate } from "@/lib/utils";

interface NfcTagManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  teamUsers: any[];
}

export function NfcTagManagementModal({
  isOpen,
  onClose,
  teamUsers,
}: NfcTagManagementModalProps) {
  const [activeTab, setActiveTab] = React.useState<"TAGS" | "LOGS" | "CREATE">("TAGS");
  const [tags, setTags] = React.useState<NfcTagItem[]>([]);
  const [logs, setLogs] = React.useState<NfcScanLogItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [copiedToken, setCopiedToken] = React.useState<string | null>(null);
  const [writingTagId, setWritingTagId] = React.useState<string | null>(null);
  const [writeFeedback, setWriteFeedback] = React.useState<{ tagId: string; success: boolean; message: string } | null>(null);

  // Form State for New Tag
  const [name, setName] = React.useState("");
  const [action, setAction] = React.useState<"CHECK_IN_ONLY" | "CHECK_OUT_ONLY" | "LUNCH_TOGGLE" | "BREAK_TOGGLE" | "BREAK_LUNCH_COMBINED">("CHECK_IN_ONLY");
  const [location, setLocation] = React.useState("");
  const [assignedUserId, setAssignedUserId] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [copiedUrlTagId, setCopiedUrlTagId] = React.useState<string | null>(null);

  const fetchTags = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/attendance/nfc/tags");
      const json = await res.json();
      if (json.success && json.data) {
        setTags(json.data);
      } else {
        setErrorMsg(json.error?.message || "Failed to load NFC tags.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error loading tags.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchLogs = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/attendance/nfc/logs?limit=50");
      const json = await res.json();
      if (json.success && json.data) {
        setLogs(json.data);
      } else {
        setErrorMsg(json.error?.message || "Failed to load scan logs.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error loading scan logs.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (isOpen) {
      if (activeTab === "TAGS") fetchTags();
      if (activeTab === "LOGS") fetchLogs();
    }
  }, [isOpen, activeTab, fetchTags, fetchLogs]);

  const handleCopyNdefText = (token?: string) => {
    if (!token) return;
    navigator.clipboard.writeText(token);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2500);
  };

  const handleCopyNdefUrl = (tag: NfcTagItem) => {
    const host = typeof window !== "undefined" ? window.location.origin : "https://crm.evolix-studio.in";
    const fullUrl = tag.url || `${host}/attendance/nfc/${tag.token}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedUrlTagId(tag.id);
    setTimeout(() => setCopiedUrlTagId(null), 2500);
  };

  const handleWriteNdefTag = async (tag: NfcTagItem, mode: "URL" | "TEXT" = "URL") => {
    if (typeof window === "undefined" || !("NDEFReader" in window)) {
      alert(`Web NFC writing is supported in Chrome for Android. On PC or iOS, copy the ${mode === "URL" ? "URL" : "Text"} and write it to the sticker using NFC Tools.`);
      return;
    }

    setWritingTagId(tag.id);
    setWriteFeedback(null);

    try {
      // @ts-ignore
      const ndef = new window.NDEFReader();
      const host = typeof window !== "undefined" ? window.location.origin : "https://crm.evolix-studio.in";
      const targetUrl = tag.url || `${host}/attendance/nfc/${tag.token}`;

      if (mode === "URL") {
        await ndef.write({
          records: [
            {
              recordType: "url",
              data: targetUrl,
            },
          ],
        });
      } else {
        await ndef.write({
          records: [
            {
              recordType: "text",
              data: tag.token,
            },
          ],
        });
      }

      setWriteFeedback({
        tagId: tag.id,
        success: true,
        message: `Tag "${tag.name}" programmed successfully as an NDEF ${mode} record! Android phones can now tap it directly. Do NOT permanently lock the tag.`,
      });

      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate([100, 50, 100]);
      }
    } catch (err: any) {
      setWriteFeedback({
        tagId: tag.id,
        success: false,
        message: err.name === "NotAllowedError"
          ? "NFC permission denied. Please allow NFC permission in Chrome."
          : `Failed to program tag: ${err.message}. Ensure tag is held close and not locked.`,
      });
    } finally {
      setWritingTagId(null);
    }
  };

  const handleInitializeDefaults = async () => {
    if (!confirm("Initialize default founder desk tags (Saifuddin, Taikhum, Qusai) and Office Exit tag?")) return;
    setIsLoading(true);
    try {
      const res = await fetch("/api/attendance/nfc/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "INITIALIZE_DEFAULTS" }),
      });
      const json = await res.json();
      if (json.success) {
        await fetchTags();
      } else {
        alert(json.error?.message || "Failed to initialize default tags.");
      }
    } catch (e: any) {
      alert(e.message || "Network error.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/attendance/nfc/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          action,
          assignedUserId: assignedUserId || null,
          location: location.trim() || null,
          description: description.trim() || null,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setName("");
        setLocation("");
        setDescription("");
        setAssignedUserId("");
        setActiveTab("TAGS");
        await fetchTags();
      } else {
        setErrorMsg(json.error?.message || "Failed to create NFC tag.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error creating tag.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRotateToken = async (tagId: string, tagName: string) => {
    if (!confirm(`Rotate token for "${tagName}"? Physical NFC tags programmed with the old identifier will stop working immediately.`)) return;
    try {
      const res = await fetch(`/api/attendance/nfc/tags/${tagId}/rotate`, {
        method: "POST",
      });
      const json = await res.json();
      if (json.success) {
        await fetchTags();
      } else {
        alert(json.error?.message || "Failed to rotate token.");
      }
    } catch (e: any) {
      alert(e.message || "Network error.");
    }
  };

  const handleToggleActive = async (tag: NfcTagItem) => {
    try {
      const res = await fetch(`/api/attendance/nfc/tags/${tag.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !tag.isActive }),
      });
      const json = await res.json();
      if (json.success) {
        await fetchTags();
      } else {
        alert(json.error?.message || "Failed to update tag status.");
      }
    } catch (e: any) {
      alert(e.message || "Network error.");
    }
  };

  const handleUpgradeToCombined = async (tag: NfcTagItem) => {
    if (!confirm(`Convert "${tag.name}" into a 2-in-1 Interactive Lunch & Break Popup tag keeping the SAME sticker token/URL?`)) return;
    try {
      const res = await fetch(`/api/attendance/nfc/tags/${tag.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "BREAK_LUNCH_COMBINED",
          name: tag.name.includes("Cafeteria") || tag.name.includes("2-in-1") ? tag.name : `${tag.name} (2-in-1 Lunch & Break)`,
          description: "Shared 2-in-1 lunch (60m) & short break (30m) popup tag",
        }),
      });
      const json = await res.json();
      if (json.success) {
        await fetchTags();
      } else {
        alert(json.error?.message || "Failed to upgrade tag.");
      }
    } catch (e: any) {
      alert(e.message || "Network error.");
    }
  };

  const handleDeleteTag = async (tag: NfcTagItem) => {
    if (!confirm(`Delete NFC tag "${tag.name}" permanently?`)) return;
    try {
      const res = await fetch(`/api/attendance/nfc/tags/${tag.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        await fetchTags();
      } else {
        alert(json.error?.message || "Failed to delete tag.");
      }
    } catch (e: any) {
      alert(e.message || "Network error.");
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl" title="NFC Smart Attendance Management">
      <div className="space-y-6">
        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setActiveTab("TAGS")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === "TAGS"
                  ? "bg-orange-500 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              Registered Tags ({tags.length})
            </button>
            <button
              onClick={() => setActiveTab("CREATE")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                activeTab === "CREATE"
                  ? "bg-orange-500 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register New Tag</span>
            </button>
            <button
              onClick={() => setActiveTab("LOGS")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                activeTab === "LOGS"
                  ? "bg-orange-500 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Scan Logs</span>
            </button>
          </div>

          <div className="flex items-center space-x-2">
            {activeTab === "TAGS" && tags.length === 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleInitializeDefaults}
                className="text-xs border-orange-300 text-orange-600 hover:bg-orange-50"
              >
                Initialize 4 Default Tags
              </Button>
            )}
            <button
              onClick={activeTab === "TAGS" ? fetchTags : fetchLogs}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs rounded-xl flex items-center space-x-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* TAB 1: REGISTERED TAGS */}
        {activeTab === "TAGS" && (
          <div className="space-y-4">
            {tags.length === 0 && !isLoading ? (
              <div className="text-center py-10 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 space-y-3">
                <Radio className="h-10 w-10 text-orange-400 mx-auto" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">No NFC Tags Registered</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Click below to automatically create the 3 founder desk tags and the office exit tag.
                </p>
                <Button
                  onClick={handleInitializeDefaults}
                  className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold text-xs"
                >
                  Initialize 4 Default Tags
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
                  <Smartphone className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">NDEF Text Mode (Zero Browser URL Launch)</p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-400 mt-0.5">
                      Tags must be programmed as <strong>NDEF Text Records</strong> (not URL/URI). Click <em>&quot;Write Tag (NFC)&quot;</em> on Android Chrome or copy the opaque text to NFC Tools. Android will never trigger unwanted URL launches when tapped. <strong>Do NOT permanently lock tags</strong> during hardware pilot testing.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {tags.map((tag) => (
                  <div
                    key={tag.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      tag.isActive
                        ? "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm hover:border-orange-200"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200/50 opacity-60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {tag.name}
                          </h4>
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold ${
                              tag.action === "BREAK_LUNCH_COMBINED"
                                ? "border-amber-300 text-amber-800 bg-amber-50"
                                : tag.action === "CHECK_IN_ONLY"
                                ? "border-emerald-200 text-emerald-700 bg-emerald-50"
                                : tag.action === "CHECK_OUT_ONLY"
                                ? "border-rose-200 text-rose-700 bg-rose-50"
                                : tag.action === "LUNCH_TOGGLE"
                                ? "border-amber-200 text-amber-700 bg-amber-50"
                                : "border-sky-200 text-sky-700 bg-sky-50"
                            }`}
                          >
                            {tag.action === "BREAK_LUNCH_COMBINED"
                              ? "LUNCH & BREAK (2-IN-1)"
                              : tag.action === "CHECK_IN_ONLY"
                              ? "CHECK-IN"
                              : tag.action === "CHECK_OUT_ONLY"
                              ? "CHECK-OUT"
                              : tag.action === "LUNCH_TOGGLE"
                              ? "LUNCH (60M)"
                              : "BREAK (30M)"}
                          </Badge>
                          {!tag.isActive && (
                            <Badge variant="outline" className="text-[10px] text-rose-500 border-rose-300">
                              Inactive
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          {tag.location && <span className="font-medium text-slate-700 dark:text-slate-300">📍 {tag.location}</span>}
                          <span>{tag.description || (tag.action === "CHECK_IN_ONLY" ? "Desk Tag" : tag.action === "CHECK_OUT_ONLY" ? "Office Exit Tag" : tag.action === "BREAK_LUNCH_COMBINED" ? "Cafeteria 2-in-1 Tag" : tag.action === "LUNCH_TOGGLE" ? "Cafeteria Lunch Tag" : "Break Room Tag")}</span>
                        </div>
                      </div>

                      {/* Power toggle */}
                      <button
                        onClick={() => handleToggleActive(tag)}
                        title={tag.isActive ? "Deactivate Tag" : "Activate Tag"}
                        className={`p-1.5 rounded-lg border text-xs transition-colors ${
                          tag.isActive
                            ? "border-emerald-200 text-emerald-600 bg-emerald-50 hover:bg-emerald-100"
                            : "border-slate-200 text-slate-400 bg-slate-100 hover:bg-slate-200"
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Metadata & Assignment */}
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span className="flex items-center gap-1.5 font-medium">
                          <User className="h-3.5 w-3.5 text-slate-400" />
                          Assigned User:
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {tag.assignedUser ? tag.assignedUser.name : "Shared (Anyone)"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span className="flex items-center gap-1.5 font-medium">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          Last Scanned:
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {tag.lastScannedAt ? formatDate(tag.lastScannedAt) : "Never"}
                        </span>
                      </div>
                    </div>

                    {/* Tag Programming Banner & Action Buttons */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      {writeFeedback && writeFeedback.tagId === tag.id && (
                        <div
                          className={`p-2.5 rounded-xl text-xs flex items-start gap-2 ${
                            writeFeedback.success
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-rose-50 text-rose-800 border border-rose-200"
                          }`}
                        >
                          <span className="font-semibold">{writeFeedback.message}</span>
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyNdefUrl(tag)}
                            className="text-xs h-8 flex-1 flex items-center justify-center gap-1.5 font-medium border-slate-300"
                            title="Copy full URL to write as NDEF URL in NFC Tools (instant mobile browser launch)"
                          >
                            {copiedUrlTagId === tag.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span className="text-emerald-600 font-bold">Copied URL!</span>
                              </>
                            ) : (
                              <>
                                <ExternalLink className="h-3.5 w-3.5 text-orange-500" />
                                <span>Copy NDEF URL</span>
                              </>
                            )}
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyNdefText(tag.token)}
                            className="text-xs h-8 flex-1 flex items-center justify-center gap-1.5 font-medium border-slate-300"
                            title="Copy opaque token to paste into NFC Tools (Text record)"
                          >
                            {copiedToken === tag.token ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span className="text-emerald-600 font-bold">Copied Token!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy Token</span>
                              </>
                            )}
                          </Button>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleWriteNdefTag(tag, "URL")}
                            disabled={writingTagId === tag.id}
                            className="text-xs h-8 flex-1 flex items-center justify-center gap-1.5 font-bold border-orange-300 text-orange-700 bg-orange-50 hover:bg-orange-100"
                            title="Program this physical tag as NDEF URL directly via Web NFC on Android"
                          >
                            <Smartphone className={`h-3.5 w-3.5 ${writingTagId === tag.id ? "animate-bounce text-orange-600" : ""}`} />
                            <span>{writingTagId === tag.id ? "Hold Tag..." : "Write URL (NFC)"}</span>
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleWriteNdefTag(tag, "TEXT")}
                            disabled={writingTagId === tag.id}
                            className="text-xs h-8 px-3 flex items-center justify-center gap-1 font-medium border-slate-200 text-slate-700 hover:bg-slate-100"
                            title="Write as NDEF Text"
                          >
                            <span>Write Text</span>
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRotateToken(tag.id, tag.name)}
                            className="text-xs h-8 px-2 text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                            title="Rotate Token"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteTag(tag)}
                            className="text-xs h-8 px-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                            title="Delete Tag"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        {(tag.action === "LUNCH_TOGGLE" || tag.action === "BREAK_TOGGLE") && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleUpgradeToCombined(tag)}
                            className="w-full text-[11px] h-7 font-bold border-amber-300 bg-amber-50/70 text-amber-800 hover:bg-amber-100"
                            title="Convert this physical tag into a 2-in-1 Lunch & Break popup without re-flashing its token"
                          >
                            Upgrade to 2-in-1 Lunch & Break Popup (Same Token)
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          </div>
        )}

        {/* TAB 2: REGISTER NEW TAG */}
        {activeTab === "CREATE" && (
          <form onSubmit={handleCreateTag} className="space-y-4 max-w-lg mx-auto py-2">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Tag Name *
              </label>
              <Input
                placeholder="e.g. Desk 4 — Huzefa, Conference Room, Main Gate..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Tag Action *
                </label>
                <Select
                  value={action}
                  onChange={(e) => setAction(e.target.value as any)}
                  options={[
                    { label: "CHECK_IN_ONLY (Desk Check-In)", value: "CHECK_IN_ONLY" },
                    { label: "CHECK_OUT_ONLY (Office Exit)", value: "CHECK_OUT_ONLY" },
                    { label: "BREAK_LUNCH_COMBINED (Cafeteria 2-in-1 Lunch & Break)", value: "BREAK_LUNCH_COMBINED" },
                    { label: "LUNCH_TOGGLE (Shared 60m Lunch Tag)", value: "LUNCH_TOGGLE" },
                    { label: "BREAK_TOGGLE (Shared 30m Break Tag)", value: "BREAK_TOGGLE" },
                  ]}
                  className="text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Assigned User (Optional)
                </label>
                <Select
                  value={assignedUserId}
                  onChange={(e) => setAssignedUserId(e.target.value)}
                  options={[
                    { label: "Shared / None (Any Staff)", value: "" },
                    ...teamUsers.map((u) => ({ label: `${u.name} (${u.role})`, value: u.id })),
                  ]}
                  className="text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Physical Location (Optional)
              </label>
              <Input
                placeholder="e.g. Desk 4, Cafeteria Counter, 2nd Floor Break Room, Main Exit..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Description / Physical Location Notes
              </label>
              <Input
                placeholder="e.g. Desk 2 near the window, exit door frame at 1.2m height..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-[11px] text-amber-800 dark:text-amber-300">
              <strong>NDEF Text identifier:</strong> A random identifier will be generated. Write it as a Text record to a compatible NFC tag, then scan inside Attendance. Use a spare tag for staging tests.
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveTab("TAGS")}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold text-xs"
              >
                {isSubmitting ? "Generating Tag..." : "Register NFC Tag"}
              </Button>
            </div>
          </form>
        )}

        {/* TAB 3: SCAN LOGS */}
        {activeTab === "LOGS" && (
          <div className="space-y-3">
            {logs.length === 0 && !isLoading ? (
              <p className="text-xs text-slate-500 text-center py-8">No NFC scan logs recorded yet.</p>
            ) : (
              <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {log.userName || "Unknown User"}
                        </span>
                        <Badge
                          variant={
                            log.status === "SUCCESS"
                              ? "success"
                              : log.status === "DUPLICATE"
                              ? "warning"
                              : "destructive"
                          }
                          className="text-[9px] font-bold px-1.5 py-0"
                        >
                          {log.status}
                        </Badge>
                        <span className="text-[10px] text-slate-400 font-medium">
                          via {log.tagName || "NFC Tag"}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-500">
                        {log.reason || (log.action === "CHECK_IN_ONLY" ? "Check-In recorded" : "Check-Out recorded")}
                      </p>
                    </div>

                    <div className="text-right text-[10px] text-slate-400 flex-shrink-0">
                      <div>{formatDate(log.createdAt)}</div>
                      {log.ipAddress && <div>IP: {log.ipAddress}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
