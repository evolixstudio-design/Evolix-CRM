"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Radio, Utensils, Coffee, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NfcTapResponse } from "@/types/nfc";
import {
  NfcBreakLunchPopupModal,
  NfcPopupPromptState,
  LunchProgressBar,
} from "./attendance-visuals";

interface NfcTapScannerProps {
  currentUser?: { id: string; name: string; email: string; role: string } | null;
  onAttendanceUpdated?: () => void;
  className?: string;
}
interface NfcReader {
  scan(options: { signal: AbortSignal }): Promise<void>;
  onreading: ((event: { message: { records: Array<{ recordType: string; encoding?: string; data: DataView }> } }) => void) | null;
  onreadingerror: (() => void) | null;
}

export function NfcTapScanner({ currentUser, onAttendanceUpdated, className = "" }: NfcTapScannerProps) {
  const [supported, setSupported] = React.useState(false);
  const [status, setStatus] = React.useState<"IDLE" | "STARTING" | "LISTENING" | "PROCESSING" | "SUCCESS" | "ERROR">("IDLE");
  const [result, setResult] = React.useState<NfcTapResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [choicePrompt, setChoicePrompt] = React.useState<NfcPopupPromptState | null>(null);
  const controller = React.useRef<AbortController | null>(null);
  const busy = React.useRef(false);
  const mounted = React.useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    setSupported(window.isSecureContext && "NDEFReader" in window);
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);

  const handleSelectBreakChoice = async (
    confirmAction: "LUNCH_START" | "BREAK_START" | "LUNCH_END" | "BREAK_END"
  ) => {
    if (!choicePrompt) return;
    const currentToken = choicePrompt.token;
    setChoicePrompt(null);
    setStatus("PROCESSING");
    setError(null);
    try {
      const response = await fetch("/api/attendance/nfc/tap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: currentToken, confirmAction }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.error?.message || payload.data?.message || "The attendance punch was rejected.");
      }
      if (!mounted.current) return;
      setResult(payload.data);
      setStatus("SUCCESS");
      onAttendanceUpdated?.();
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : "Failed to record break action.");
        setStatus("ERROR");
      }
    }
  };

  const start = async () => {
    if (busy.current || !currentUser) return;
    busy.current = true;
    controller.current?.abort();
    const scanController = new AbortController();
    controller.current = scanController;
    setError(null);
    setResult(null);
    setChoicePrompt(null);
    setStatus("STARTING");
    try {
      const Reader = (window as unknown as { NDEFReader: new () => NfcReader }).NDEFReader;
      const reader = new Reader();
      reader.onreadingerror = () => {
        scanController.abort();
        busy.current = false;
        if (mounted.current) { setError("Tag could not be read. Hold it still, then start scanning again."); setStatus("ERROR"); }
      };
      reader.onreading = async (event) => {
        if (scanController.signal.aborted) return;
        scanController.abort();
        try {
          let token: string | null = null;
          const textRecord = event.message.records.find((record) => record.recordType === "text");
          const urlRecord = event.message.records.find((record) => record.recordType === "url");

          if (textRecord) {
            const text = new TextDecoder(textRecord.encoding || "utf-8").decode(textRecord.data);
            token = (text.startsWith("EVOLIX:TAG:") ? text.slice("EVOLIX:TAG:".length) : text).trim();
          } else if (urlRecord) {
            const url = new TextDecoder().decode(urlRecord.data);
            const match = url.match(/\/attendance\/nfc\/([A-Za-z0-9_-]+)/);
            if (match) token = match[1];
          }

          if (!token || !/^[A-Za-z0-9_-]{1,256}$/.test(token)) {
            throw new Error("Could not detect a valid Evolix NFC tag. Ensure tag has a registered token or URL.");
          }

          if (!mounted.current) return;
          setStatus("PROCESSING");
          const response = await fetch("/api/attendance/nfc/tap", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
          });
          const payload = await response.json();
          if (!response.ok || !payload.success || !payload.data) {
            throw new Error(payload.error?.message || payload.data?.message || "The attendance punch was rejected.");
          }
          if (!mounted.current) return;

          // If combined tag requires choosing Lunch vs Break or confirming End Lunch/Break
          if (payload.data.requiresChoice) {
            setChoicePrompt({
              token,
              tagName: payload.data.tagName,
              popupMode: payload.data.popupMode || "CHOICE",
              hasTakenLunchToday: payload.data.hasTakenLunchToday,
              breakMinutesRemaining: payload.data.breakMinutesRemaining,
              lunchMinutesUsed: payload.data.lunchMinutesUsed,
              lunchMinutesRemaining: payload.data.lunchMinutesRemaining,
              breakMinutesUsed: payload.data.breakMinutesUsed,
              activeSessionElapsedMinutes: payload.data.activeSessionElapsedMinutes,
              overageMinutes: payload.data.overageMinutes,
              warning: payload.data.warning,
              message: payload.data.message,
            });
            setStatus("IDLE");
            return;
          }

          setResult(payload.data);
          setStatus("SUCCESS");
          onAttendanceUpdated?.();
        } catch (failure) {
          if (mounted.current) {
            setError(failure instanceof Error ? failure.message : "Network error. Check today's attendance before retrying.");
            setStatus("ERROR");
          }
        } finally { busy.current = false; }
      };
      await reader.scan({ signal: scanController.signal });
      if (mounted.current && !scanController.signal.aborted) setStatus("LISTENING");
    } catch (failure) {
      busy.current = false;
      if (!mounted.current || scanController.signal.aborted) return;
      setError(failure instanceof Error && failure.name === "NotAllowedError"
        ? "NFC permission was denied. Enable NFC permission and try again."
        : "NFC could not start. Check device support, NFC settings, and browser permissions.");
      setStatus("ERROR");
    }
  };

  const scanning = status === "STARTING" || status === "LISTENING";
  return (
    <section className={`rounded-2xl border bg-card p-5 space-y-4 ${className}`} aria-label="NFC attendance scanner">
      <div className="flex items-center gap-3">
        <Radio className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
        <div>
          <h3 className="font-semibold">Smart NFC Attendance</h3>
          <p className="text-sm text-muted-foreground">Scan your assigned desk, shared cafeteria 2-in-1 lunch/break tag, or office exit.</p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {supported ? "Compatible Web NFC is active. Start scanner and tap any registered Evolix NFC tag (NDEF Text or URL format) to record punches touchlessly."
          : "Web NFC is unavailable in this browser. Use a compatible Android device with Chrome or request an authorized manual punch."}
      </p>

      {/* Interactive Break / Lunch Selection & Warning Modal Popup */}
      <NfcBreakLunchPopupModal
        isOpen={!!choicePrompt}
        prompt={choicePrompt}
        isSubmitting={status === "PROCESSING"}
        onSelectAction={handleSelectBreakChoice}
        onClose={() => setChoicePrompt(null)}
      />

      <div role="status" aria-live="polite" className="text-sm">
        {status === "LISTENING" && (
          <div className="flex items-center gap-2 text-primary font-medium">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-orange-500"></span>
            </span>
            <span>Listening for Evolix NFC tag (Desk, Cafeteria 2-in-1, Exit)...</span>
          </div>
        )}
        {status === "PROCESSING" && "Recording attendance punch on server..."}
        {status === "SUCCESS" && result && (
          <div className={`p-3.5 rounded-xl space-y-2 border ${
            result.warning
              ? "bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-400"
              : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
          }`}>
            <div className={`flex items-center gap-2 font-bold ${
              result.warning ? "text-rose-800 dark:text-rose-200" : "text-emerald-800 dark:text-emerald-200"
            }`}>
              {result.action === "LUNCH_START" || result.action === "LUNCH_END" ? (
                <Utensils className="h-4 w-4 text-amber-600" />
              ) : result.action === "BREAK_START" || result.action === "BREAK_END" ? (
                <Coffee className="h-4 w-4 text-sky-600" />
              ) : result.action === "OVERTIME_START" ? (
                <Clock className="h-4 w-4 text-indigo-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span>{result.action.replace("_", " ")}: {result.message}</span>
            </div>
            {result.warning && (
              <div className="p-2.5 rounded-lg bg-rose-100/90 border border-rose-300 text-xs font-bold text-rose-900 flex items-start gap-1.5">
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{result.warning}</span>
              </div>
            )}
            {result.breakMinutesRemaining !== undefined && (
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Break remaining today: <strong>{result.breakMinutesRemaining} minutes</strong> (used {result.breakMinutesUsed || 0}m / 30m allowance)
              </p>
            )}
            {result.lunchMinutesUsed !== undefined && (
              <LunchProgressBar
                usedMinutes={result.lunchMinutesUsed}
                limitMinutes={60}
                hasTakenLunchToday={result.hasTakenLunchToday}
              />
            )}
          </div>
        )}
      </div>
      {error && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={start} disabled={!supported || !currentUser || scanning || status === "PROCESSING"} className="min-h-11">
          {status === "STARTING" ? "Starting scanner…" : status === "PROCESSING" ? "Recording…" : "Start NFC scanner"}
        </Button>
        {scanning && <Button variant="outline" className="min-h-11" onClick={() => {
          controller.current?.abort(); busy.current = false; setStatus("IDLE");
        }}>Stop scanning</Button>}
      </div>
    </section>
  );
}
