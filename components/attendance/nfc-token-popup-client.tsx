"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Coffee,
  Radio,
  Utensils,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NfcTagStatusResponse, NfcTapResponse } from "@/types/nfc";
import {
  LunchProgressBar,
  NfcBreakLunchPopupModal,
  NfcPopupPromptState,
} from "./attendance-visuals";

export function NfcTokenPopupClient({
  token,
  initialStatus,
}: {
  token: string;
  initialStatus: NfcTagStatusResponse;
}) {
  const router = useRouter();
  const [popupOpen, setPopupOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [result, setResult] = React.useState<NfcTapResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const tag = initialStatus.tag;
  const st = initialStatus.userAttendanceState;

  const currentMode: "CHOICE" | "END_LUNCH" | "END_BREAK" =
    st?.currentState === "ON_LUNCH"
      ? "END_LUNCH"
      : st?.currentState === "ON_BREAK"
      ? "END_BREAK"
      : "CHOICE";

  const overageMinutes =
    currentMode === "END_LUNCH"
      ? Math.max(0, (st?.lunchMinutesUsed || 0) - 60)
      : currentMode === "END_BREAK"
      ? Math.max(0, (st?.breakMinutesUsed || 0) - 30)
      : 0;

  const initialPrompt: NfcPopupPromptState = {
    token,
    tagName: tag?.name,
    popupMode: currentMode,
    hasTakenLunchToday: st?.hasTakenLunchToday,
    lunchMinutesUsed: st?.lunchMinutesUsed,
    lunchMinutesRemaining: Math.max(0, 60 - (st?.lunchMinutesUsed || 0)),
    breakMinutesUsed: st?.breakMinutesUsed,
    breakMinutesRemaining: st?.breakMinutesRemaining ?? 30,
    activeSessionElapsedMinutes: st?.activeSessionElapsedMinutes,
    overageMinutes,
    warning:
      overageMinutes > 0 && currentMode === "END_LUNCH"
        ? `You exceeded the 60-minute lunch limit by ${overageMinutes}m (${st?.lunchMinutesUsed}m used). Ending lunch counts extra time for founder review.`
        : overageMinutes > 0 && currentMode === "END_BREAK"
        ? `Daily short breaks exceeded 30 minutes by ${overageMinutes}m.`
        : null,
  };

  // Auto-open popup immediately whenever the combined Lunch & Break tag URL is opened during an active shift
  React.useEffect(() => {
    if (st?.isCheckedIn && !st?.isCheckedOut && st?.currentState !== "REGULAR_SHIFT_CLOSED" && !result) {
      setPopupOpen(true);
    }
  }, [st?.isCheckedIn, st?.isCheckedOut, st?.currentState, result]);

  const handleAction = async (confirmAction: "LUNCH_START" | "BREAK_START" | "LUNCH_END" | "BREAK_END") => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/attendance/nfc/tap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, confirmAction }),
      });
      const json = await res.json();
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || "Failed to process break tap.");
      }
      setResult(json.data);
      setPopupOpen(false);
    } catch (err: any) {
      setError(err?.message || "Failed to record punch.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Shift not active yet (not checked in / already checked out / 10pm settled)
  if (!st?.isCheckedIn || st?.isCheckedOut || st?.currentState === "REGULAR_SHIFT_CLOSED") {
    return (
      <div className="py-4 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
          <AlertTriangle className="h-8 w-8" />
        </div>
        <div className="space-y-1">
          <Badge variant="destructive" className="text-[10px]">No Active Shift</Badge>
          <h2 className="text-lg font-extrabold text-slate-900">{tag?.name || "Cafeteria 2-in-1 Tag"}</h2>
          <p className="text-xs text-slate-600">
            {st?.currentState === "REGULAR_SHIFT_CLOSED"
              ? "Your regular shift closed at 10:00 PM IST. Scan your personal Desk Tag to start Overtime before taking a break."
              : "Please check in at your Desk NFC tag first before taking lunch or a short break."}
          </p>
        </div>
        <Link
          href="/attendance"
          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
        >
          <span>Open Attendance Dashboard</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  // Completed action result card (with RED warning preserved without auto-closing!)
  if (result) {
    const isOk = result.status === "SUCCESS";
    return (
      <div className="py-2 space-y-4">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-md ${
              result.warning
                ? "bg-rose-50 border border-rose-300 text-rose-600"
                : isOk
                ? "bg-emerald-50 border border-emerald-200 text-emerald-600"
                : "bg-rose-50 border border-rose-200 text-rose-600"
            }`}
          >
            {result.action === "LUNCH_START" || result.action === "LUNCH_END" ? (
              <Utensils className="h-8 w-8" />
            ) : result.action === "BREAK_START" || result.action === "BREAK_END" ? (
              <Coffee className="h-8 w-8" />
            ) : (
              <CheckCircle2 className="h-8 w-8" />
            )}
          </div>
          <Badge variant={result.warning ? "destructive" : isOk ? "success" : "destructive"} className="text-[10px] font-bold">
            {result.action.replace("_", " ")}
          </Badge>
          <h2 className="text-lg font-extrabold text-slate-900">{result.userName}</h2>
          <p className="text-xs text-slate-600">{result.message}</p>
        </div>

        {result.warning && (
          <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-400 text-rose-900 flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-extrabold uppercase text-rose-800">Time Limit Warning</p>
              <p className="font-medium leading-relaxed">{result.warning}</p>
            </div>
          </div>
        )}

        {result.lunchMinutesUsed !== undefined && (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <LunchProgressBar
              usedMinutes={result.lunchMinutesUsed}
              limitMinutes={60}
              hasTakenLunchToday={result.hasTakenLunchToday}
            />
          </div>
        )}

        <Button
          onClick={() => router.push("/attendance")}
          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-xs"
        >
          <span>{result.warning ? "I Understand — Open Dashboard" : "Open Attendance Dashboard"}</span>
          <ArrowRight className="h-3.5 w-3.5 ml-2" />
        </Button>
      </div>
    );
  }

  return (
    <div className="py-4 text-center space-y-4">
      <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto">
        <Radio className="h-8 w-8 animate-pulse" />
      </div>
      <div className="space-y-1">
        <Badge variant="warning" className="text-[10px] font-bold">2-in-1 Break Terminal</Badge>
        <h2 className="text-lg font-extrabold text-slate-900">{tag?.name}</h2>
        <p className="text-xs text-slate-600">Select or confirm your break session in the popup.</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Button
          onClick={() => setPopupOpen(true)}
          className="w-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold rounded-xl"
        >
          Open Break Selection Popup
        </Button>
        <Link href="/attendance" className="text-xs text-slate-500 hover:text-slate-900 py-1.5">
          Return to Attendance Dashboard
        </Link>
      </div>

      <NfcBreakLunchPopupModal
        isOpen={popupOpen}
        prompt={initialPrompt}
        isSubmitting={isSubmitting}
        onSelectAction={handleAction}
        onClose={() => setPopupOpen(false)}
      />
    </div>
  );
}
