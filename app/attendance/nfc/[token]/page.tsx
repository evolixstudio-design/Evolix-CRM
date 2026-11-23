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
import { processNfcTap } from "@/lib/services/nfc-attendance.service";
import { AutoRedirect } from "./auto-redirect";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

interface PageProps {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{ test?: string }>;
}

export default async function NfcTapPage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const token = resolvedParams?.token ? decodeURIComponent(resolvedParams.token).trim() : "";
  const isTestMode = resolvedSearchParams?.test === "true";

  const headersList = await headers();
  const ipAddress =
    headersList.get("x-forwarded-for")?.split(",")[0].trim() ||
    headersList.get("x-real-ip") ||
    "local";
  const userAgent = headersList.get("user-agent") || undefined;

  // 1. Authenticate Current User
  const user = await getCurrentUser();

  // 2. Process Tap Server-Side (Instant execution, zero client-side hydration freeze)
  let tapResult: any = null;
  let errorMessage: string | null = null;

  if (!token) {
    errorMessage = "No NFC tag token detected in URL. Please scan a valid registered Evolix NFC tag.";
  } else if (user) {
    try {
      tapResult = await processNfcTap({
        user,
        token,
        ipAddress,
        userAgent,
      });
    } catch (err: any) {
      errorMessage = err?.message || "An unexpected error occurred processing your NFC tap.";
    }
  }

  const isSuccess = tapResult?.status === "SUCCESS";
  const isDuplicate = tapResult?.status === "DUPLICATE";
  const isRejected = tapResult?.status === "REJECTED";

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900 flex flex-col justify-between p-4 sm:p-6 font-sans">
      {/* Auto-redirect meta fallback for complete reliability across all mobile browsers */}
      {(isSuccess || isDuplicate) && (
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

          {/* STATE 2: Tap Processed (Success or Duplicate) */}
          {user && tapResult && (
            <div className="py-2 space-y-5">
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

              {/* Auto-redirect countdown & manual link */}
              {(isSuccess || isDuplicate) ? (
                <AutoRedirect target="/attendance" delaySeconds={3} />
              ) : (
                <div className="pt-2">
                  <Link
                    href="/attendance"
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl shadow-sm text-xs flex items-center justify-center gap-2"
                  >
                    <span>View Attendance Dashboard</span>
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
