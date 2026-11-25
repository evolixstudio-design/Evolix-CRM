import * as React from "react";
import { headers } from "next/headers";
import Link from "next/link";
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
  Coffee,
  Utensils,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/auth/session";
import { getNfcTagStatus, processNfcTap } from "@/lib/services/nfc-attendance.service";
import { NfcTokenPopupClient } from "@/components/attendance/nfc-token-popup-client";
import { AutoRedirect } from "./auto-redirect";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

interface PageProps {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{ test?: string; choice?: string }>;
}

export default async function NfcTapPage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const token = resolvedParams?.token ? decodeURIComponent(resolvedParams.token).trim() : "";
  const breakChoice = resolvedSearchParams?.choice === "LUNCH" || resolvedSearchParams?.choice === "BREAK"
    ? (resolvedSearchParams.choice as "LUNCH" | "BREAK")
    : undefined;

  const headersList = await headers();
  const ipAddress =
    headersList.get("x-forwarded-for")?.split(",")[0].trim() ||
    headersList.get("x-real-ip") ||
    "local";
  const userAgent = headersList.get("user-agent") || undefined;

  // 1. Authenticate Current User
  const user = await getCurrentUser();

  // 2. Inspect tag status read-only first so 2-in-1 Break/Lunch opens an interactive modal popup cleanly
  let tagStatus: any = null;
  let tapResult: any = null;
  let errorMessage: string | null = null;
  let renderInteractivePopup = false;

  if (!token) {
    errorMessage = "No NFC tag token detected in URL. Please scan a valid registered Evolix NFC tag.";
  } else if (user) {
    try {
      tagStatus = await getNfcTagStatus(user, token);
      if (tagStatus?.valid && tagStatus.tag?.action === "BREAK_LUNCH_COMBINED" && !breakChoice) {
        renderInteractivePopup = true;
      } else {
        tapResult = await processNfcTap({
          user,
          token,
          ipAddress,
          userAgent,
          breakChoice,
        });
      }
    } catch (err: any) {
      errorMessage = err?.message || "An unexpected error occurred processing your NFC tap.";
    }
  }

  const isSuccess = tapResult?.status === "SUCCESS";
  const isDuplicate = tapResult?.status === "DUPLICATE";
  const hasWarning = !!tapResult?.warning;
  const requiresChoice = !!tapResult?.requiresChoice;

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900 flex flex-col justify-between p-4 sm:p-6 font-sans">
      {/* Auto-redirect meta fallback only when no interactive popup and no warning to acknowledge */}
      {(isSuccess || isDuplicate) && !requiresChoice && !renderInteractivePopup && !hasWarning && (
        <head>
          <meta httpEquiv="refresh" content="3;url=/attendance" />
        </head>
      )}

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
      <main className="w-full max-w-md mx-auto flex-1 flex flex-col justify-center py-4">
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl shadow-slate-200/50 border border-slate-100/80 relative overflow-hidden">
          {/* Subtle top orange glow accent */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />

          {/* STATE 1: Unauthenticated */}
          {!user && (
            <div className="py-6 flex flex-col items-center text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <ShieldCheck className="h-8 w-8" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-extrabold text-slate-900">Authentication Required</h2>
                <p className="text-xs text-slate-600 leading-relaxed max-w-xs">
                  Please log in with your Evolix account to verify your identity and record attendance.
                </p>
              </div>
              <Link
                href={`/login?callbackUrl=/attendance/nfc/${encodeURIComponent(token)}`}
                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold py-3 rounded-xl shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 text-sm"
              >
                <span>Log In to Record Tap</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}

          {/* STATE 2A-NEW: Always Interactive Modal Popup for Combined Break/Lunch Tag */}
          {user && renderInteractivePopup && tagStatus && (
            <NfcTokenPopupClient token={token} initialStatus={tagStatus} />
          )}

          {/* STATE 2A: Interactive Break Selection (Fallback) */}
          {user && !renderInteractivePopup && tapResult && requiresChoice && (
            <div className="py-2 space-y-5">
              <div className="flex flex-col items-center text-center space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-50 to-orange-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-md shadow-amber-500/10">
                  <Sparkles className="h-8 w-8 text-amber-600" />
                </div>
                <div className="space-y-1">
                  <Badge variant="outline" className="text-[10px] font-bold uppercase tracking-wider border-amber-200 text-amber-700 bg-amber-50/50">
                    Break Selection
                  </Badge>
                  <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                    Choose Break Type
                  </h2>
                  <p className="text-xs text-slate-600 font-medium max-w-xs mx-auto">
                    {tapResult.message}
                  </p>
                </div>
              </div>

              {/* Options */}
              <div className="space-y-3 pt-1">
                {/* Lunch Option */}
                {tapResult.hasTakenLunchToday ? (
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/80 opacity-60 flex items-center justify-between cursor-not-allowed">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                        <Utensils className="h-5 w-5" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-700">Lunch Break</span>
                          <Badge variant="outline" className="text-[9px] border-slate-300 text-slate-500 bg-slate-100">
                            Already Used Today
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">1 session max per day • Unused time does not remain</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Link
                    href={`/attendance/nfc/${encodeURIComponent(token)}?choice=LUNCH`}
                    className="p-4 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-50/80 to-orange-50/60 hover:border-orange-400 hover:shadow-md transition-all flex items-center justify-between group block"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-sm shadow-amber-500/30 shrink-0">
                        <Utensils className="h-5 w-5" />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 group-hover:text-orange-600 transition-colors">Lunch Break</span>
                          <Badge className="text-[9px] bg-amber-500 text-white hover:bg-amber-600">60 Min</Badge>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">Paid 60-minute daily allowance (single daily session)</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-orange-500 group-hover:translate-x-0.5 transition-transform" />
                  </Link>
                )}

                {/* Short Break Option */}
                <Link
                  href={`/attendance/nfc/${encodeURIComponent(token)}?choice=BREAK`}
                  className="p-4 rounded-2xl border-2 border-sky-200 bg-gradient-to-r from-sky-50/80 to-blue-50/60 hover:border-sky-400 hover:shadow-md transition-all flex items-center justify-between group block"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-sky-500 to-blue-500 text-white flex items-center justify-center shadow-sm shadow-sky-500/30 shrink-0">
                      <Coffee className="h-5 w-5" />
                    </div>
                    <div className="text-left">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 group-hover:text-sky-600 transition-colors">Short Break</span>
                        <Badge className="text-[9px] bg-sky-500 text-white hover:bg-sky-600">
                          {tapResult.breakMinutesRemaining ?? 30}m Left
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {tapResult.breakMinutesRemaining ?? 30}m remaining of daily 30m paid allowance
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-sky-500 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              </div>

              {/* Notice */}
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl text-[11px] text-slate-500 text-center">
                Employees cannot take both breaks simultaneously. Returning tap automatically resumes active work.
              </div>

              {/* Cancel button */}
              <div className="pt-1">
                <Link
                  href="/attendance"
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Cancel / Return to Dashboard</span>
                </Link>
              </div>
            </div>
          )}

          {/* STATE 2B: Tap Processed (Success or Duplicate) */}
          {user && !renderInteractivePopup && tapResult && !requiresChoice && (
            <div className="py-2 space-y-5">
              {/* RED OVERAGE WARNING BANNER WHEN EXCEEDED */}
              {tapResult.warning && (
                <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-400 text-rose-900 flex items-start gap-2.5 animate-pulse">
                  <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <p className="font-extrabold uppercase tracking-wide text-rose-800">
                      Lunch / Break Overage Warning
                    </p>
                    <p className="font-medium leading-relaxed">{tapResult.warning}</p>
                  </div>
                </div>
              )}

              {/* Status Graphic & Headline */}
              <div className="flex flex-col items-center text-center space-y-3">
                <div
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-md ${
                    isSuccess
                      ? tapResult.action === "CHECK_IN" || tapResult.action === "OVERTIME_START"
                        ? "bg-emerald-50 border border-emerald-200 text-emerald-600 shadow-emerald-500/10"
                        : tapResult.action === "LUNCH_START" || tapResult.action === "LUNCH_END"
                        ? "bg-amber-50 border border-amber-200 text-amber-600 shadow-amber-500/10"
                        : tapResult.action === "BREAK_START" || tapResult.action === "BREAK_END"
                        ? "bg-sky-50 border border-sky-200 text-sky-600 shadow-sky-500/10"
                        : "bg-indigo-50 border border-indigo-200 text-indigo-600 shadow-indigo-500/10"
                      : isDuplicate
                      ? "bg-amber-50 border border-amber-200 text-amber-600 shadow-amber-500/10"
                      : "bg-rose-50 border border-rose-200 text-rose-600 shadow-rose-500/10"
                  }`}
                >
                  {isSuccess ? (
                    tapResult.action === "CHECK_IN" || tapResult.action === "OVERTIME_START" ? (
                      <LogIn className="h-8 w-8" />
                    ) : tapResult.action === "LUNCH_START" || tapResult.action === "LUNCH_END" ? (
                      <Utensils className="h-8 w-8" />
                    ) : tapResult.action === "BREAK_START" || tapResult.action === "BREAK_END" ? (
                      <Coffee className="h-8 w-8" />
                    ) : (
                      <LogOut className="h-8 w-8" />
                    )
                  ) : isDuplicate ? (
                    <Clock className="h-8 w-8" />
                  ) : (
                    <AlertCircle className="h-8 w-8" />
                  )}
                </div>

                <div className="space-y-1">
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      isSuccess
                        ? "border-emerald-200 text-emerald-700 bg-emerald-50/50"
                        : isDuplicate
                        ? "border-amber-200 text-amber-700 bg-amber-50/50"
                        : "border-rose-200 text-rose-700 bg-rose-50/50"
                    }`}
                  >
                    {isSuccess
                      ? tapResult.action
                      : isDuplicate
                      ? "Already Recorded"
                      : "Punch Rejected"}
                  </Badge>
                  <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                    {tapResult.userName || user.name}
                  </h2>
                  <p className="text-xs text-slate-600 font-medium max-w-xs mx-auto">
                    {tapResult.message}
                  </p>
                </div>
              </div>

              {/* Data Summary Card */}
              <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 space-y-2.5">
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

              {/* Helpful Hardware Notice */}
              <div className="bg-amber-50/70 border border-amber-200/60 rounded-xl p-3 text-[11px] text-amber-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-amber-900">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  <span>NFC Setup Tip: Instant Touchless Scanning</span>
                </div>
                <p className="leading-relaxed">
                  You tapped a URL-formatted NFC sticker. To scan instantly in the background without opening Chrome tabs, rewrite this tag with the <strong>NDEF Text Token</strong> using NFC Tools or in Attendance → Manage Tags.
                </p>
              </div>

              {/* Auto-redirect countdown & manual link (never auto-skip warning alerts) */}
              {(isSuccess || isDuplicate) && !hasWarning ? (
                <AutoRedirect target="/attendance" delaySeconds={3} />
              ) : (
                <div className="pt-2">
                  <Link
                    href="/attendance"
                    className={`w-full font-bold py-2.5 rounded-xl shadow-sm text-xs flex items-center justify-center gap-2 ${
                      hasWarning
                        ? "bg-rose-600 hover:bg-rose-700 text-white"
                        : "bg-slate-900 hover:bg-slate-800 text-white"
                    }`}
                  >
                    <span>{hasWarning ? "I Understand — Open Dashboard" : "View Attendance Dashboard"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* STATE 3: Error */}
          {user && !tapResult && errorMessage && (
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <AlertCircle className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900">Attendance Error</h2>
                <p className="text-xs text-rose-600 font-medium">{errorMessage}</p>
              </div>
              <div className="pt-2 w-full">
                <Link
                  href="/attendance"
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl shadow-sm text-xs flex items-center justify-center gap-2"
                >
                  <span>Open Attendance Dashboard</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md mx-auto text-center py-2 text-[11px] text-slate-400">
        Evolix OS • Smart NFC Attendance Network • Protected by Session Authorization
      </footer>
    </div>
  );
}
