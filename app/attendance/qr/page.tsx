"use client";

import * as React from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  CheckCircle2,
  LogOut,
  LogIn,
  Clock,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  User,
  ArrowRight,
  ShieldCheck,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

function QrCheckInPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") || "";

  const [isLoading, setIsLoading] = React.useState(true);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [currentUser, setCurrentUser] = React.useState<any>(null);
  const [scanResult, setScanResult] = React.useState<any>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Unauthenticated login form state
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [teamMembers, setTeamMembers] = React.useState<any[]>([]);
  const [selectedMember, setSelectedMember] = React.useState<any>(null);

  // Fetch current user and attempt automatic scan
  const initializeScan = React.useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      // Check current session
      const meRes = await fetch("/api/auth/me");
      if (meRes.ok) {
        const meJson = await meRes.json();
        if (meJson.success && meJson.data) {
          setCurrentUser(meJson.data);

          // Auto-trigger scan
          const scanRes = await fetch("/api/attendance/qr-scan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token, notes: "Mobile Phone Camera Scan" }),
          });

          const scanJson = await scanRes.json();
          if (scanJson.success && scanJson.data) {
            setScanResult(scanJson.data);
          } else {
            setErrorMsg(scanJson.error?.message || "Failed to record attendance.");
          }
          return;
        }
      }

      // If not logged in, fetch quick team member list for 1-tap select
      const teamRes = await fetch("/api/auth/quick-members").catch(() => null);
      if (teamRes && teamRes.ok) {
        const teamJson = await teamRes.json();
        if (teamJson.success && teamJson.data) {
          setTeamMembers(teamJson.data);
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    initializeScan();
  }, [initializeScan]);

  const handleManualLoginScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);

    const targetEmail = selectedMember ? selectedMember.email : email;

    try {
      const res = await fetch("/api/attendance/qr-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          email: targetEmail,
          password,
          notes: "Mobile Phone Camera Scan",
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Authentication failed.");
      }

      setScanResult(json.data);
      setCurrentUser(json.data.user);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to authenticate.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Background glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 left-1/2 -translate-x-1/2 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-teal-500/20 text-teal-400 border border-teal-500/30 shadow-lg shadow-teal-500/10 mb-3">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-black tracking-tight text-white">EVOLIX OS</h1>
          <p className="text-xs text-slate-400 font-medium mt-0.5">Office QR Attendance Terminal</p>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-8 text-center shadow-2xl backdrop-blur-xl space-y-4">
            <RefreshCw className="mx-auto h-10 w-10 animate-spin text-teal-400" />
            <p className="text-sm font-bold text-white">Verifying Office QR Code...</p>
            <p className="text-xs text-slate-400">Recording your check-in / check-out time in IST</p>
          </div>
        )}

        {/* Error State */}
        {!isLoading && errorMsg && (
          <div className="rounded-3xl border border-rose-900/60 bg-rose-950/40 p-6 text-center shadow-2xl backdrop-blur-xl space-y-4 mb-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/30">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Unable to Record Attendance</h3>
              <p className="text-xs text-rose-300/80 mt-1">{errorMsg}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => initializeScan()}
              className="border-rose-800 bg-rose-900/30 text-rose-200 text-xs hover:bg-rose-900/50"
            >
              Try Again
            </Button>
          </div>
        )}

        {/* Success Result Screen */}
        {!isLoading && scanResult && (
          <div
            className={`rounded-3xl border p-6 text-center shadow-2xl backdrop-blur-xl space-y-5 animate-in fade-in zoom-in-95 duration-300 ${
              scanResult.action === "CHECK_IN"
                ? "border-emerald-500/50 bg-gradient-to-b from-emerald-950/60 via-slate-900/90 to-slate-900"
                : scanResult.action === "CHECK_OUT"
                ? "border-amber-500/50 bg-gradient-to-b from-amber-950/60 via-slate-900/90 to-slate-900"
                : "border-teal-500/50 bg-gradient-to-b from-teal-950/60 via-slate-900/90 to-slate-900"
            }`}
          >
            {/* Action Icon */}
            <div
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-3xl shadow-xl border ${
                scanResult.action === "CHECK_IN"
                  ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                  : scanResult.action === "CHECK_OUT"
                  ? "bg-amber-500/20 text-amber-400 border-amber-500/40"
                  : "bg-teal-500/20 text-teal-400 border-teal-500/40"
              }`}
            >
              {scanResult.action === "CHECK_IN" ? (
                <LogIn className="h-8 w-8" />
              ) : scanResult.action === "CHECK_OUT" ? (
                <LogOut className="h-8 w-8" />
              ) : (
                <CheckCircle2 className="h-8 w-8" />
              )}
            </div>

            {/* Title & Message */}
            <div className="space-y-1">
              <Badge
                variant="default"
                className={`text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 ${
                  scanResult.action === "CHECK_IN"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                    : scanResult.action === "CHECK_OUT"
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                    : "bg-teal-500/20 text-teal-300 border-teal-500/30"
                }`}
              >
                {scanResult.action === "CHECK_IN"
                  ? "Office Check-In Successful"
                  : scanResult.action === "CHECK_OUT"
                  ? "Office Check-Out Logged"
                  : "Attendance Complete"}
              </Badge>

              <h2 className="text-lg font-black text-white pt-1">
                {scanResult.user ? `Hello, ${scanResult.user.name}!` : "Attendance Recorded!"}
              </h2>
              <p className="text-xs text-slate-300">{scanResult.message}</p>
            </div>

            {/* Time Breakdown Card */}
            <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-4 grid grid-cols-2 gap-3 text-left">
              <div>
                <p className="text-[10px] uppercase font-semibold text-slate-500">Recorded At</p>
                <p className="text-sm font-black text-teal-400 mt-0.5">{scanResult.time || "Just now"}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-semibold text-slate-500">Working Time</p>
                <p className="text-sm font-black text-white mt-0.5">
                  {scanResult.durationMinutes !== null && scanResult.durationMinutes !== undefined
                    ? `${Math.floor(scanResult.durationMinutes / 60)}h ${scanResult.durationMinutes % 60}m`
                    : "Started"}
                </p>
              </div>
            </div>

            {/* Navigation Actions */}
            <div className="pt-2 space-y-2">
              <Button
                onClick={() => router.push("/attendance")}
                className="w-full bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold text-xs shadow-lg shadow-teal-500/20"
              >
                View Attendance Dashboard
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* Quick Phone Login / Identity Confirmation if not logged in */}
        {!isLoading && !scanResult && (
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-xl space-y-5">
            <div>
              <h3 className="text-sm font-bold text-white">Confirm Your Identity</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Sign in once on your phone to enable instant 1-second QR check-in & check-out.
              </p>
            </div>

            <form onSubmit={handleManualLoginScan} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="your.email@evolix.io"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold text-xs shadow-lg shadow-teal-500/20"
              >
                {isSubmitting ? (
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="mr-1.5 h-3.5 w-3.5" />
                )}
                {isSubmitting ? "Recording Attendance..." : "Confirm & Check In / Out"}
              </Button>
            </form>
          </div>
        )}

        {/* Footer */}
        <p className="text-[11px] text-slate-500 text-center mt-6">
          Evolix OS • Asia/Kolkata (IST UTC+5:30) • Smart QR Terminal
        </p>
      </div>
    </div>
  );
}

export default function QrCheckInPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 text-center">
          <RefreshCw className="h-8 w-8 text-teal-400 animate-spin mb-3" />
          <p className="text-sm font-semibold text-slate-300">Loading Attendance Terminal...</p>
        </div>
      }
    >
      <QrCheckInPageContent />
    </React.Suspense>
  );
}
