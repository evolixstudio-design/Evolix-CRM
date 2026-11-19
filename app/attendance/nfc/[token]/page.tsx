"use client";

import * as React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  LogOut,
  LogIn,
  Clock,
  AlertCircle,
  Radio,
  ArrowRight,
  ShieldCheck,
  Building2,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NfcTapResponse } from "@/types/nfc";

export const dynamic = "force-dynamic";

export default function NfcTapPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Safely extract token from params or directly from pathname fallback
  const pathnameToken = typeof window !== "undefined"
    ? window.location.pathname.split("/").filter(Boolean).pop()
    : "";
  const token = ((params?.token as string) || pathnameToken || "").trim();
  const isTestMode = searchParams.get("test") === "true";

  const [isLoading, setIsLoading] = React.useState(true);
  const [currentUser, setCurrentUser] = React.useState<any>(null);
  const [tapResult, setTapResult] = React.useState<NfcTapResponse | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [retryCount, setRetryCount] = React.useState(0);
  const [showDelayedHint, setShowDelayedHint] = React.useState(false);

  // Refs prevent React strict-mode unmount race conditions
  const executedRef = React.useRef(false);
  const isMountedRef = React.useRef(true);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Show a helpful hint if mobile cell network takes > 4s
  React.useEffect(() => {
    if (!isLoading) {
      setShowDelayedHint(false);
      return;
    }
    const timer = setTimeout(() => {
      if (isMountedRef.current && isLoading) {
        setShowDelayedHint(true);
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [isLoading]);

  // Authenticate session and trigger automatic tap submission
  React.useEffect(() => {
    if (!token) {
      setIsLoading(false);
      setErrorMsg("No NFC tag token detected in URL. Please scan a valid registered Evolix NFC tag.");
      return;
    }

    if (executedRef.current) return;
    executedRef.current = true;

    async function executeNfcTap() {
      setIsLoading(true);
      setErrorMsg(null);
      setShowDelayedHint(false);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      try {
        // 1. Verify Active Session
        const authRes = await fetch("/api/auth/me", {
          signal: controller.signal,
          headers: { "Cache-Control": "no-cache" },
        });

        if (!authRes.ok || authRes.status === 401) {
          if (isMountedRef.current) {
            setCurrentUser(null);
            setIsLoading(false);
          }
          return;
        }

        const authJson = await authRes.json();
        if (!authJson.success || !authJson.data) {
          if (isMountedRef.current) {
            setCurrentUser(null);
            setIsLoading(false);
          }
          return;
        }

        if (isMountedRef.current) {
          setCurrentUser(authJson.data);
        }

        // If in safe Test Simulation Mode, execute read-only check (zero mutations)
        if (isTestMode) {
          const statusRes = await fetch(`/api/attendance/nfc/status?token=${encodeURIComponent(token)}`, {
            signal: controller.signal,
            headers: { "Cache-Control": "no-cache" },
          });
          const statusJson = await statusRes.json();
          if (isMountedRef.current) {
            if (statusJson.success && statusJson.data?.valid) {
              const tagInfo = statusJson.data.tag;
              setTapResult({
                success: true,
                status: "SUCCESS",
                action: tagInfo.action === "CHECK_IN_ONLY" ? "CHECK_IN" : "CHECK_OUT",
                message: `[TEST SIMULATION] NFC Tag '${tagInfo.name}' is verified active and valid. Zero attendance records were modified.`,
                userName: authJson.data.name,
                tagName: tagInfo.name,
              });
            } else {
              setErrorMsg(statusJson.data?.error || statusJson.error?.message || "Invalid or inactive NFC tag in test inspection.");
            }
          }
          return;
        }

        // 2. Execute Authenticated NFC Tap (State-Mutating)
        const tapRes = await fetch("/api/attendance/nfc/tap", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-cache",
          },
          body: JSON.stringify({ token }),
          signal: controller.signal,
        });

        const tapJson = await tapRes.json();

        if (isMountedRef.current) {
          if (tapJson.data) {
            setTapResult(tapJson.data);
          } else {
            setErrorMsg(tapJson.error?.message || "Failed to process NFC tap.");
          }
        }
      } catch (err: any) {
        if (isMountedRef.current) {
          if (err.name === "AbortError") {
            setErrorMsg("Request timed out. Please verify your network connection and tap again.");
          } else {
            setErrorMsg(err.message || "A network error occurred while communicating with the server.");
          }
        }
      } finally {
        clearTimeout(timeoutId);
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    }

    executeNfcTap();
  }, [token, isTestMode, retryCount]);

  const handleRetry = () => {
    executedRef.current = false;
    setErrorMsg(null);
    setTapResult(null);
    setIsLoading(true);
    setRetryCount((c) => c + 1);
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900 flex flex-col justify-between p-4 sm:p-6 font-sans">
      {/* Top Header */}
      <header className="w-full max-w-md mx-auto flex items-center justify-between py-3">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-md shadow-orange-500/20">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-slate-900">Evolix OS</h1>
            <p className="text-[11px] font-semibold text-orange-600 uppercase tracking-wider">
              Smart NFC Attendance
            </p>
          </div>
        </div>

        <Badge variant="outline" className="text-[10px] font-bold border-orange-200 text-orange-700 bg-orange-50/50">
          IST (UTC+5:30)
        </Badge>
      </header>

      {/* Main Container */}
      <main className="w-full max-w-md mx-auto flex-1 flex flex-col justify-center py-6">
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl shadow-slate-200/50 border border-slate-100/80 relative overflow-hidden">
          {/* Subtle top orange glow accent */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />

          {/* Loading Processing State */}
          {isLoading && (
            <div className="py-10 flex flex-col items-center justify-center text-center space-y-4">
              <div className="relative">
                <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-amber-500/20 to-orange-500/20 animate-ping absolute inset-0" />
                <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-lg shadow-orange-500/30 relative">
                  <Radio className="h-9 w-9 animate-pulse" />
                </div>
              </div>
              <div className="space-y-1 pt-2">
                <h2 className="text-lg font-bold text-slate-900">Validating NFC Tap...</h2>
                <p className="text-xs text-slate-500 font-medium">
                  Verifying authenticated identity and recording shift timestamp...
                </p>
              </div>

              {showDelayedHint && (
                <div className="pt-3 animate-fade-in space-y-2">
                  <p className="text-[11px] text-amber-600 font-medium">
                    Connection taking longer than usual...
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRetry}
                    className="text-xs border-amber-300 text-amber-800 bg-amber-50/60 hover:bg-amber-100"
                  >
                    Retry Tap Now
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Unauthenticated Login Prompt */}
          {!isLoading && !currentUser && (
            <div className="py-6 flex flex-col items-center text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <ShieldCheck className="h-8 w-8" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-extrabold text-slate-900">Authentication Required</h2>
                <p className="text-xs text-slate-600 leading-relaxed max-w-xs">
                  Please log in with your Evolix account to verify your identity and record your attendance.
                </p>
              </div>

              <Button
                onClick={() => router.push(`/login?callbackUrl=/attendance/nfc/${token}`)}
                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold py-3 rounded-xl shadow-md shadow-orange-500/20 flex items-center justify-center gap-2"
              >
                <span>Log In to Record Tap</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Result State */}
          {!isLoading && currentUser && tapResult && (
            <div className="py-2 space-y-6">
              {/* Status Header */}
              <div className="flex flex-col items-center text-center space-y-3">
                {tapResult.status === "SUCCESS" && (
                  <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-sm">
                    {tapResult.action === "CHECK_IN" ? (
                      <LogIn className="h-8 w-8 text-emerald-600" />
                    ) : (
                      <LogOut className="h-8 w-8 text-sky-600" />
                    )}
                  </div>
                )}

                {tapResult.status === "DUPLICATE" && (
                  <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm">
                    <Clock className="h-8 w-8 text-amber-600" />
                  </div>
                )}

                {tapResult.status === "REJECTED" && (
                  <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shadow-sm">
                    <AlertCircle className="h-8 w-8 text-rose-600" />
                  </div>
                )}

                <div className="space-y-1">
                  <Badge
                    variant={
                      tapResult.status === "SUCCESS"
                        ? "success"
                        : tapResult.status === "DUPLICATE"
                        ? "warning"
                        : "destructive"
                    }
                    className="font-bold text-[11px] px-3 py-0.5"
                  >
                    {tapResult.status === "SUCCESS"
                      ? tapResult.action === "CHECK_IN"
                        ? "CHECK-IN CONFIRMED"
                        : "CHECK-OUT CONFIRMED"
                      : tapResult.status === "DUPLICATE"
                      ? "ALREADY RECORDED"
                      : "SCAN REJECTED"}
                  </Badge>

                  <h2 className="text-xl font-extrabold text-slate-900 tracking-tight pt-1">
                    {tapResult.userName || currentUser.name}
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">
                    {tapResult.message}
                  </p>
                </div>
              </div>

              {/* Data Summary Card */}
              <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium flex items-center gap-1.5">
                    <Radio className="h-3.5 w-3.5 text-orange-500" />
                    NFC Device Tag:
                  </span>
                  <span className="font-bold text-slate-800">{tapResult.tagName || "Registered Tag"}</span>
                </div>

                {tapResult.timestamp && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      Recorded Timestamp:
                    </span>
                    <span className="font-bold text-slate-900">{tapResult.timestamp} IST</span>
                  </div>
                )}

                {tapResult.durationMinutes !== undefined && tapResult.durationMinutes !== null && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      Total Shift Duration:
                    </span>
                    <span className="font-bold text-emerald-700">
                      {Math.floor(tapResult.durationMinutes / 60)}h {tapResult.durationMinutes % 60}m
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/60">
                  <span className="text-slate-500 font-medium flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    Office Facility:
                  </span>
                  <span className="font-semibold text-slate-700">Evolix Studio HQ</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                <Button
                  onClick={() => router.push("/attendance")}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl shadow-sm text-xs flex items-center justify-center gap-2"
                >
                  <span>View Attendance Dashboard</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* Error State */}
          {!isLoading && errorMsg && (
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <AlertCircle className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900">Attendance Error</h2>
                <p className="text-xs text-rose-600 font-medium">{errorMsg}</p>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={handleRetry}
                  className="text-xs"
                >
                  Try Again
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => router.push("/attendance")}
                  className="text-xs text-slate-500"
                >
                  Attendance Dashboard
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md mx-auto text-center py-2 text-[11px] text-slate-400">
        Evolix OS • NFC Desk & Exit Sensor Network • Protected by Session Authorization
      </footer>
    </div>
  );
}
