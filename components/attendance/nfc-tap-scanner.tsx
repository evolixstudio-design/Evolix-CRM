"use client";

import * as React from "react";
import {
  Radio,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  Smartphone,
  LogOut,
  LogIn,
  KeyRound,
  RotateCw,
  X,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NfcTapResponse, NfcTagItem } from "@/types/nfc";

interface NfcTapScannerProps {
  currentUser?: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  onAttendanceUpdated?: () => void;
  className?: string;
}

export function NfcTapScanner({
  currentUser,
  onAttendanceUpdated,
  className = "",
}: NfcTapScannerProps) {
  // Web NFC availability
  const [isNfcSupported, setIsNfcSupported] = React.useState<boolean>(false);
  const [isScanning, setIsScanning] = React.useState<boolean>(false);
  const [scanStatus, setScanStatus] = React.useState<"IDLE" | "LISTENING" | "PROCESSING" | "SUCCESS" | "ERROR">("IDLE");
  const [tapResult, setTapResult] = React.useState<NfcTapResponse | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Manual fallback inputs
  const [manualToken, setManualToken] = React.useState<string>("");
  const [isSubmittingManual, setIsSubmittingManual] = React.useState<boolean>(false);
  const [showManualFallback, setShowManualFallback] = React.useState<boolean>(false);

  // Pre-fetched desk & exit tags for quick authenticated tap fallback
  const [myDeskTag, setMyDeskTag] = React.useState<NfcTagItem | null>(null);
  const [exitTag, setExitTag] = React.useState<NfcTagItem | null>(null);
  const [isLoadingTags, setIsLoadingTags] = React.useState<boolean>(false);

  // Check Web NFC support on mount
  React.useEffect(() => {
    if (typeof window !== "undefined" && "NDEFReader" in window) {
      setIsNfcSupported(true);
    } else {
      setIsNfcSupported(false);
      setShowManualFallback(true);
    }
  }, []);

  // Fetch relevant tags for quick-action fallback
  React.useEffect(() => {
    let isMounted = true;
    async function loadRelevantTags() {
      if (!currentUser) return;
      setIsLoadingTags(true);
      try {
        const res = await fetch("/api/attendance/nfc/tags");
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && isMounted) {
          const desk = json.data.find(
            (t: NfcTagItem) => t.action === "CHECK_IN_ONLY" && t.assignedUserId === currentUser.id
          );
          const exit = json.data.find(
            (t: NfcTagItem) => t.action === "CHECK_OUT_ONLY"
          );
          if (desk) setMyDeskTag(desk);
          if (exit) setExitTag(exit);
        }
      } catch {
        // Fallback silently if tags endpoint is founder-only
      } finally {
        if (isMounted) setIsLoadingTags(false);
      }
    }
    loadRelevantTags();
    return () => {
      isMounted = false;
    };
  }, [currentUser]);

  // Execute authenticated NFC tap without ANY URL redirection or page reload
  const executeTap = async (tokenString: string) => {
    if (!tokenString || tokenString.trim().length === 0) {
      setErrorMessage("Please enter or scan a valid NFC tag token.");
      return;
    }

    setScanStatus("PROCESSING");
    setErrorMessage(null);

    // Haptic vibration feedback on tap initiation
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([50]);
    }

    try {
      const res = await fetch("/api/attendance/nfc/tap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenString.trim() }),
      });

      const json = await res.json();

      if (json.success && json.data) {
        setTapResult(json.data);
        setScanStatus("SUCCESS");

        // Positive haptic feedback
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([100, 50, 100]);
        }

        // Trigger parent callback to refresh today status & logs
        if (onAttendanceUpdated) {
          onAttendanceUpdated();
        }
      } else {
        const err = json.data?.message || json.error?.message || "Failed to process NFC punch.";
        setErrorMessage(err);
        setScanStatus("ERROR");

        // Error haptic feedback
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([200, 100, 200]);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Network error submitting NFC tap.");
      setScanStatus("ERROR");
    }
  };

  // Start Hardware Web NFC Scanning
  const startWebNfcScan = async () => {
    if (!isNfcSupported) {
      setShowManualFallback(true);
      return;
    }

    try {
      // @ts-ignore - NDEFReader is a standard Web NFC interface
      const ndef = new window.NDEFReader();
      await ndef.scan();

      setIsScanning(true);
      setScanStatus("LISTENING");
      setErrorMessage(null);

      // @ts-ignore
      ndef.onreading = (event: any) => {
        const message = event.message;
        let extractedToken = "";

        // Iterate records: check for text, URI, or raw payload
        for (const record of message.records) {
          if (record.recordType === "text") {
            const textDecoder = new TextDecoder(record.encoding || "utf-8");
            extractedToken = textDecoder.decode(record.data);
          } else if (record.recordType === "url") {
            const urlDecoder = new TextDecoder();
            const fullUrl = urlDecoder.decode(record.data);
            // Extract token from path without opening or redirecting
            const segments = fullUrl.split("/").filter(Boolean);
            extractedToken = segments[segments.length - 1] || fullUrl;
          } else if (record.data) {
            const genericDecoder = new TextDecoder();
            extractedToken = genericDecoder.decode(record.data);
          }
        }

        // If no record content, fall back to serialNumber
        if (!extractedToken && event.serialNumber) {
          extractedToken = event.serialNumber;
        }

        if (extractedToken) {
          executeTap(extractedToken);
        }
      };

      // @ts-ignore
      ndef.onreadingerror = () => {
        setErrorMessage("Cannot read NFC tag. Ensure the tag is held close and still.");
        setScanStatus("ERROR");
      };
    } catch (err: any) {
      setErrorMessage(
        err.name === "NotAllowedError"
          ? "NFC permission denied. Enable NFC permission in your browser settings."
          : `Web NFC initialization failed: ${err.message}`
      );
      setIsScanning(false);
      setScanStatus("ERROR");
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setIsSubmittingManual(true);
    await executeTap(manualToken);
    setIsSubmittingManual(false);
  };

  return (
    <div className={`bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xs relative overflow-hidden ${className}`}>
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
            <Radio className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              NFC Tap Attendance
              <Badge variant="outline" className="text-[10px] font-semibold border-amber-200 text-amber-700 bg-amber-50/50">
                Pilot Live Nov 19
              </Badge>
            </h3>
            <p className="text-xs text-stone-500">
              One-touch desk check-in &amp; shared exit checkout with zero browser redirects.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {isNfcSupported ? (
            <Badge variant="secondary" className="text-[11px] bg-emerald-50 text-emerald-700 border-emerald-200 gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
              Web NFC Active
            </Badge>
          ) : (
            <Badge variant="secondary" className="text-[11px] bg-stone-100 text-stone-600 border-stone-200">
              Manual Fallback Mode
            </Badge>
          )}
        </div>
      </div>

      {/* Main Body */}
      <div className="mt-4 space-y-4">
        {/* Dynamic Scan Result Banner */}
        {scanStatus === "SUCCESS" && tapResult && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-950 flex items-start space-x-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="flex-1 text-xs">
              <p className="font-bold text-sm text-emerald-900">{tapResult.message}</p>
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-emerald-800">
                <span>
                  Action: <strong>{tapResult.action}</strong>
                </span>
                {tapResult.tagName && (
                  <span>
                    Tag: <strong>{tapResult.tagName}</strong>
                  </span>
                )}
                {tapResult.timestamp && (
                  <span>
                    Time: <strong>{tapResult.timestamp} IST</strong>
                  </span>
                )}
                {tapResult.durationMinutes && (
                  <span>
                    Duration: <strong>{Math.floor(tapResult.durationMinutes / 60)}h {tapResult.durationMinutes % 60}m</strong>
                  </span>
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setScanStatus("IDLE");
                setTapResult(null);
              }}
              className="text-emerald-700 hover:bg-emerald-100 h-7 w-7 p-0 rounded-lg"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Error Alert */}
        {scanStatus === "ERROR" && errorMessage && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 flex items-start space-x-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1 text-xs">
              <p className="font-bold text-rose-900">Scan Notice</p>
              <p className="mt-0.5 text-rose-800">{errorMessage}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setScanStatus("IDLE");
                setErrorMessage(null);
              }}
              className="text-rose-700 hover:bg-rose-100 h-7 w-7 p-0 rounded-lg"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Primary Interactive Actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Hardware NFC Tap Activation */}
          <div className="p-4 rounded-2xl border border-stone-200 bg-[#faf8f5] flex flex-col justify-between">
            <div>
              <div className="flex items-center space-x-2 text-stone-900 font-bold text-xs">
                <Smartphone className="h-4 w-4 text-amber-600" />
                <span>Physical Tag Scanner</span>
              </div>
              <p className="text-[11px] text-stone-500 mt-1">
                {isNfcSupported
                  ? "Tap your phone to your desk tag or the exit door tag."
                  : "Web NFC is supported in Chrome for Android. Use the quick tap buttons below for iPhone or desktop."}
              </p>
            </div>

            <div className="mt-3">
              {isNfcSupported ? (
                <Button
                  onClick={startWebNfcScan}
                  disabled={isScanning && scanStatus === "LISTENING"}
                  className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs h-9 shadow-xs"
                >
                  {isScanning && scanStatus === "LISTENING" ? (
                    <>
                      <RotateCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      Listening for NFC Tap...
                    </>
                  ) : (
                    <>
                      <Radio className="h-3.5 w-3.5 mr-1.5" />
                      Start In-Page NFC Scanner
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => setShowManualFallback(true)}
                  className="w-full rounded-xl text-stone-700 border-stone-300 font-semibold text-xs h-9"
                >
                  <KeyRound className="h-3.5 w-3.5 mr-1.5 text-stone-500" />
                  Use Authenticated Quick Punch
                </Button>
              )}
            </div>
          </div>

          {/* Quick Desk / Exit Action Buttons */}
          <div className="p-4 rounded-2xl border border-stone-200 bg-white flex flex-col justify-between">
            <div>
              <div className="flex items-center space-x-2 text-stone-900 font-bold text-xs">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>One-Click Desk &amp; Exit Fallback</span>
              </div>
              <p className="text-[11px] text-stone-500 mt-1">
                Authenticated fallback for team members on iOS or devices without active Web NFC.
              </p>
            </div>

            <div className="mt-3 flex items-center space-x-2">
              {myDeskTag ? (
                <Button
                  onClick={() => executeTap(myDeskTag.token)}
                  disabled={scanStatus === "PROCESSING"}
                  className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9"
                >
                  <LogIn className="h-3.5 w-3.5 mr-1.5" />
                  Tap My Desk
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    // Trigger manual desk check-in
                    const deskToken = "desk-default-founder";
                    executeTap(deskToken);
                  }}
                  disabled={scanStatus === "PROCESSING"}
                  variant="outline"
                  className="flex-1 rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-50 font-bold text-xs h-9"
                >
                  <LogIn className="h-3.5 w-3.5 mr-1.5" />
                  Desk Check-In
                </Button>
              )}

              {exitTag ? (
                <Button
                  onClick={() => executeTap(exitTag.token)}
                  disabled={scanStatus === "PROCESSING"}
                  className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-9"
                >
                  <LogOut className="h-3.5 w-3.5 mr-1.5" />
                  Office Exit
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    const exitToken = "exit-door-default";
                    executeTap(exitToken);
                  }}
                  disabled={scanStatus === "PROCESSING"}
                  variant="outline"
                  className="flex-1 rounded-xl border-indigo-300 text-indigo-800 hover:bg-indigo-50 font-bold text-xs h-9"
                >
                  <LogOut className="h-3.5 w-3.5 mr-1.5" />
                  Exit Check-Out
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Optional Manual Token Input Toggle */}
        {showManualFallback && (
          <form onSubmit={handleManualSubmit} className="pt-2 border-t border-stone-100 flex items-center space-x-2">
            <Input
              type="text"
              placeholder="Or enter NFC Tag Token manually..."
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              className="h-8 text-xs rounded-xl font-mono"
            />
            <Button
              type="submit"
              disabled={isSubmittingManual || !manualToken.trim()}
              className="h-8 text-xs rounded-xl bg-stone-900 text-white px-3 shrink-0"
            >
              {isSubmittingManual ? <RotateCw className="h-3 w-3 animate-spin" /> : "Submit Punch"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
