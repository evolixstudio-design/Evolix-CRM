"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NfcTapResponse } from "@/types/nfc";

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
  const controller = React.useRef<AbortController | null>(null);
  const busy = React.useRef(false);
  const mounted = React.useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    setSupported(window.isSecureContext && "NDEFReader" in window);
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);

  const start = async () => {
    if (busy.current || !currentUser) return;
    busy.current = true;
    controller.current?.abort();
    const scanController = new AbortController();
    controller.current = scanController;
    setError(null);
    setResult(null);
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
        // One hardware read per explicit scan; do not navigate or accept URL/serial-number fallbacks.
        scanController.abort();
        try {
          const textRecord = event.message.records.find((record) => record.recordType === "text");
          if (!textRecord) throw new Error("This is a legacy or unsupported tag. Ask an administrator to program an NDEF text tag.");
          const text = new TextDecoder(textRecord.encoding || "utf-8").decode(textRecord.data);
          const token = (text.startsWith("EVOLIX:TAG:") ? text.slice("EVOLIX:TAG:".length) : text).trim();
          if (!/^[A-Za-z0-9_-]{1,256}$/.test(token)) throw new Error("The tag identifier is invalid.");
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
          <h3 className="font-semibold">NFC attendance</h3>
          <p className="text-sm text-muted-foreground">Scan your assigned desk to check in or the shared exit to check out.</p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {supported ? "Compatible Web NFC is available. Start the scanner and grant permission when prompted."
          : "Web NFC is unavailable in this browser. Use a compatible Android device or ask an administrator about an approved reader or manual attendance."}
      </p>
      <p className="text-xs text-muted-foreground">Static NFC tags identify a desk or exit; they do not prove physical presence cryptographically. Manual punches are recorded separately.</p>
      <div role="status" aria-live="polite" className="text-sm">
        {status === "LISTENING" && "Listening for an Evolix NDEF text tag…"}
        {status === "PROCESSING" && "Recording attendance…"}
        {status === "SUCCESS" && result && <p className="flex items-start gap-2"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />{result.message}</p>}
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
