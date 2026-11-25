"use client";

import * as React from "react";
import {
  Clock,
  Coffee,
  Utensils,
  Briefcase,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  LogOut,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { AttendanceStateType } from "@/types/attendance";

export function formatMinutesCompact(mins: number | null | undefined): string {
  if (mins === null || mins === undefined) return "—";
  const safe = Math.max(0, Math.round(mins));
  const hrs = Math.floor(safe / 60);
  const rem = safe % 60;
  if (hrs === 0) return `${rem}m`;
  if (rem === 0) return `${hrs}h 0m`;
  return `${hrs}h ${rem}m`;
}

export function getStateBadge(state?: AttendanceStateType | null) {
  switch (state) {
    case "WORKING":
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-bold gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Working
        </Badge>
      );
    case "ON_LUNCH":
      return (
        <Badge className="bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 text-[10px] font-bold gap-1">
          <Utensils className="h-3 w-3" />
          On Lunch
        </Badge>
      );
    case "ON_BREAK":
      return (
        <Badge className="bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800 text-[10px] font-bold gap-1">
          <Coffee className="h-3 w-3" />
          Short Break
        </Badge>
      );
    case "OVERTIME_WORKING":
      return (
        <Badge className="bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700 text-[10px] font-bold gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-pulse" />
          Overtime
        </Badge>
      );
    case "REGULAR_SHIFT_CLOSED":
      return (
        <Badge className="bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800 text-[10px] font-bold gap-1">
          <Clock className="h-3 w-3" />
          10 PM Settled
        </Badge>
      );
    case "CHECKED_OUT":
      return (
        <Badge className="bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700 text-[10px] font-bold gap-1">
          <LogOut className="h-3 w-3" />
          Checked Out
        </Badge>
      );
    case "EXCEPTION_REQUIRES_REVIEW":
      return (
        <Badge className="bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 text-[10px] font-bold gap-1">
          <ShieldAlert className="h-3 w-3" />
          Needs Review
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] text-stone-400 border-stone-200">
          Not Checked In
        </Badge>
      );
  }
}

export function LiveOvertimeCounter({
  activeSince,
  baseMinutes = 0,
  compact = false,
}: {
  activeSince?: string | null;
  baseMinutes?: number;
  compact?: boolean;
}) {
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  React.useEffect(() => {
    if (!activeSince) {
      setElapsedSeconds(0);
      return;
    }
    const startMs = new Date(activeSince).getTime();
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [activeSince]);

  if (!activeSince) {
    if (!baseMinutes) {
      return <span className="text-stone-400 text-[11px]">0m</span>;
    }
    return (
      <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800 text-[10px] font-bold">
        OT: {formatMinutesCompact(baseMinutes)}
      </Badge>
    );
  }

  // Note: baseMinutes already includes elapsed minutes calculated server-side when fetched;
  // so track purely closed base or live HH:MM:SS of the ongoing session cleanly.
  const hrs = Math.floor(elapsedSeconds / 3600);
  const mins = Math.floor((elapsedSeconds % 3600) / 60);
  const secs = elapsedSeconds % 60;
  const hhmmss = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono font-bold rounded-xl border ${
        compact
          ? "px-2 py-0.5 text-[11px] bg-indigo-50 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700"
          : "px-2.5 py-1 text-xs bg-indigo-500/20 text-indigo-200 border-indigo-400/40"
      }`}
    >
      <span className="h-2 w-2 rounded-full bg-indigo-400 animate-ping" />
      <span>{hhmmss}</span>
      {baseMinutes > Math.floor(elapsedSeconds / 60) && (
        <span className="text-[10px] opacity-80">(Total {formatMinutesCompact(baseMinutes)})</span>
      )}
    </span>
  );
}

export function LunchProgressBar({
  usedMinutes,
  limitMinutes = 60,
  hasTakenLunchToday = false,
  isOngoing = false,
  compact = false,
  darkTheme = false,
}: {
  usedMinutes: number;
  limitMinutes?: number;
  hasTakenLunchToday?: boolean;
  isOngoing?: boolean;
  compact?: boolean;
  darkTheme?: boolean;
}) {
  const safeUsed = Math.max(0, Math.round(usedMinutes || 0));
  const overage = Math.max(0, safeUsed - limitMinutes);
  const isOver = overage > 0;
  const pct = Math.min(100, Math.round((safeUsed / limitMinutes) * 100));

  const barColor = isOver
    ? "bg-rose-600"
    : pct >= 75
    ? "bg-amber-500"
    : "bg-emerald-500";

  return (
    <div className={compact ? "space-y-1 min-w-[130px]" : "space-y-1.5 w-full"}>
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span
          className={`font-bold flex items-center gap-1 ${
            isOver
              ? darkTheme
                ? "text-rose-400"
                : "text-rose-700"
              : darkTheme
              ? "text-amber-300"
              : "text-stone-700"
          }`}
        >
          {safeUsed}m / {limitMinutes}m
          {hasTakenLunchToday && !isOngoing && !compact && (
            <span className="opacity-70 font-normal">(1/1 Done)</span>
          )}
        </span>

        {isOver ? (
          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-extrabold text-[9px] tracking-tight animate-pulse">
            +{overage}m OVER
          </span>
        ) : isOngoing ? (
          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold text-[9px]">
            LIVE
          </span>
        ) : null}
      </div>

      <div
        className={`w-full rounded-full overflow-hidden ${
          compact ? "h-1.5" : "h-2"
        } ${
          isOver
            ? darkTheme
              ? "bg-rose-950/70 ring-1 ring-rose-500/50"
              : "bg-rose-100 ring-1 ring-rose-300"
            : darkTheme
            ? "bg-stone-800"
            : "bg-stone-200"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function ActivityColorBadges({
  regularMinutes = 0,
  lunchMinutes = 0,
  lunchOverageMinutes = 0,
  breakMinutes = 0,
  breakOverageMinutes = 0,
  overtimeMinutes = 0,
  overtimeActiveSince,
}: {
  regularMinutes?: number;
  lunchMinutes?: number;
  lunchOverageMinutes?: number;
  breakMinutes?: number;
  breakOverageMinutes?: number;
  overtimeMinutes?: number;
  overtimeActiveSince?: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Badge
        className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px] font-semibold gap-1 px-2 py-0.5"
        title="Normal Working Hours"
      >
        <Briefcase className="h-2.5 w-2.5 text-emerald-600" />
        Work: {formatMinutesCompact(regularMinutes)}
      </Badge>

      <Badge
        className={`text-[10px] font-semibold gap-1 px-2 py-0.5 ${
          lunchOverageMinutes > 0
            ? "bg-rose-100 text-rose-800 border-rose-300 font-bold"
            : "bg-amber-50 text-amber-800 border-amber-200"
        }`}
        title={lunchOverageMinutes > 0 ? `Lunch exceeded limit by ${lunchOverageMinutes}m` : "Lunch Break"}
      >
        <Utensils className="h-2.5 w-2.5" />
        Lunch: {lunchMinutes}m
        {lunchOverageMinutes > 0 ? ` (+${lunchOverageMinutes}m)` : ""}
      </Badge>

      <Badge
        className={`text-[10px] font-semibold gap-1 px-2 py-0.5 ${
          breakOverageMinutes > 0
            ? "bg-rose-100 text-rose-800 border-rose-300 font-bold"
            : "bg-sky-50 text-sky-800 border-sky-200"
        }`}
        title="Short Break"
      >
        <Coffee className="h-2.5 w-2.5" />
        Break: {breakMinutes}m
      </Badge>

      {(overtimeMinutes > 0 || overtimeActiveSince) && (
        <LiveOvertimeCounter
          activeSince={overtimeActiveSince}
          baseMinutes={overtimeMinutes}
          compact
        />
      )}
    </div>
  );
}

export interface NfcPopupPromptState {
  token: string;
  tagName?: string;
  popupMode: "CHOICE" | "END_LUNCH" | "END_BREAK";
  hasTakenLunchToday?: boolean;
  lunchMinutesUsed?: number;
  lunchMinutesRemaining?: number;
  breakMinutesUsed?: number;
  breakMinutesRemaining?: number;
  activeSessionElapsedMinutes?: number;
  overageMinutes?: number;
  warning?: string | null;
  message?: string;
}

export function NfcBreakLunchPopupModal({
  isOpen,
  prompt,
  isSubmitting,
  onSelectAction,
  onClose,
}: {
  isOpen: boolean;
  prompt: NfcPopupPromptState | null;
  isSubmitting: boolean;
  onSelectAction: (action: "LUNCH_START" | "BREAK_START" | "LUNCH_END" | "BREAK_END") => void;
  onClose: () => void;
}) {
  if (!prompt) return null;

  const isLunchEnd = prompt.popupMode === "END_LUNCH";
  const isBreakEnd = prompt.popupMode === "END_BREAK";
  const overage = prompt.overageMinutes || 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isLunchEnd
          ? "Active Lunch Session"
          : isBreakEnd
          ? "Active Short Break Session"
          : "Choose Your Break Type"
      }
      description={prompt.tagName ? `Tag: ${prompt.tagName}` : "Cafeteria 2-in-1 Smart Break Terminal"}
      className="max-w-md"
    >
      <div className="space-y-4">
        {/* RED OVERAGE WARNING WHEN EXCEEDED */}
        {overage > 0 && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border-2 border-rose-400 text-rose-900 flex items-start gap-2.5 animate-pulse">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-extrabold uppercase tracking-wide text-rose-800">
                Break Limit Exceeded (+{overage}m Over)
              </p>
              <p className="font-medium leading-relaxed">
                {prompt.warning ||
                  `You have exceeded the allowed limit by ${overage} minutes. Excess time is counted and flagged in founder reports.`}
              </p>
            </div>
          </div>
        )}

        {/* END ACTIVE LUNCH MODE */}
        {isLunchEnd && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <Utensils className="h-4 w-4 text-amber-600" />
                  Lunch Elapsed Today
                </span>
                <span className="text-sm font-black text-stone-900">
                  {prompt.lunchMinutesUsed || 0} mins
                </span>
              </div>
              <LunchProgressBar
                usedMinutes={prompt.lunchMinutesUsed || 0}
                limitMinutes={60}
                isOngoing
              />
              <p className="text-[11px] text-stone-600">
                1 lunch session max per day. Unused minutes do not carry forward once ended.
              </p>
            </div>

            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => onSelectAction("LUNCH_END")}
              className={`w-full h-12 rounded-xl font-bold text-sm text-white shadow-md ${
                overage > 0
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600"
              }`}
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {isSubmitting ? "Ending Lunch..." : "End Lunch & Resume Work"}
            </Button>
          </div>
        )}

        {/* END ACTIVE SHORT BREAK MODE */}
        {isBreakEnd && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl border border-sky-200 bg-sky-50/70 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                  <Coffee className="h-4 w-4 text-sky-600" />
                  Cumulative Short Breaks Today
                </span>
                <span className="text-sm font-black text-stone-900">
                  {prompt.breakMinutesUsed || 0}m / 30m
                </span>
              </div>
              <LunchProgressBar
                usedMinutes={prompt.breakMinutesUsed || 0}
                limitMinutes={30}
                isOngoing
              />
            </div>

            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => onSelectAction("BREAK_END")}
              className="w-full h-12 rounded-xl font-bold text-sm bg-sky-600 hover:bg-sky-700 text-white shadow-md"
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {isSubmitting ? "Ending Break..." : "End Short Break & Resume Work"}
            </Button>
          </div>
        )}

        {/* CHOICE MODE: START LUNCH VS START SHORT BREAK */}
        {prompt.popupMode === "CHOICE" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
              <span>Select one break type below. Only one break session can run at a time.</span>
            </div>

            {/* Lunch Option */}
            <button
              type="button"
              disabled={prompt.hasTakenLunchToday || isSubmitting}
              onClick={() => onSelectAction("LUNCH_START")}
              className={`w-full p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between ${
                prompt.hasTakenLunchToday
                  ? "border-stone-200 bg-stone-100 opacity-55 cursor-not-allowed"
                  : "border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 hover:border-orange-500 hover:shadow-md cursor-pointer"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    prompt.hasTakenLunchToday
                      ? "bg-stone-300 text-stone-600"
                      : "bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-sm"
                  }`}
                >
                  <Utensils className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-stone-900">Lunch Break</span>
                    <Badge
                      variant={prompt.hasTakenLunchToday ? "default" : "warning"}
                      className="text-[10px] font-bold"
                    >
                      {prompt.hasTakenLunchToday ? "Disabled • Used Today" : "60 Min Limit"}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    {prompt.hasTakenLunchToday
                      ? `Completed (${prompt.lunchMinutesUsed || 0}m used). Cannot start a 2nd lunch today.`
                      : "Single daily session • Over-1h time counts & triggers warning."}
                  </p>
                </div>
              </div>
              {!prompt.hasTakenLunchToday && <ArrowRight className="h-4 w-4 text-orange-600 shrink-0" />}
            </button>

            {/* Short Break Option */}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onSelectAction("BREAK_START")}
              className="w-full p-4 rounded-2xl border-2 border-sky-200 bg-gradient-to-r from-sky-50 to-blue-50 hover:border-sky-500 hover:shadow-md transition-all text-left flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-sky-500 to-blue-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Coffee className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-stone-900">Short Break</span>
                    <Badge variant="info" className="text-[10px] font-bold">
                      {prompt.breakMinutesRemaining ?? 30}m Remaining
                    </Badge>
                  </div>
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    Cumulative 30m daily pool ({prompt.breakMinutesUsed || 0}m used so far).
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-sky-600 shrink-0" />
            </button>
          </div>
        )}

        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          disabled={isSubmitting}
          className="w-full text-xs text-stone-500 hover:text-stone-900"
        >
          Cancel
        </Button>
      </div>
    </Modal>
  );
}
