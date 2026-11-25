"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Clock,
  CheckCircle2,
  LogOut,
  LogIn,
  Calendar,
  AlertCircle,
  Radio,
  RefreshCw,
  Utensils,
  Coffee,
  Edit3,
  History,
  ShieldCheck,
  Lock,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AttendanceItem,
  TodayAttendanceStatus,
  AttendanceStatusType,
  PartnerLiveAuditItem,
} from "@/types/attendance";
import { formatDate } from "@/lib/utils";
import { NfcTagManagementModal } from "@/components/attendance/nfc-tag-management-modal";
import { NfcTapScanner } from "@/components/attendance/nfc-tap-scanner";
import {
  ActivityColorBadges,
  LiveOvertimeCounter,
  LunchProgressBar,
  formatMinutesCompact,
  getStateBadge,
} from "@/components/attendance/attendance-visuals";
import {
  AttendanceAuditTrailModal,
  EditAttendanceStatusModal,
} from "@/components/attendance/attendance-audit-modals";

function AttendanceDashboardInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const auditParam = searchParams.get("audit");

  const [user, setUser] = React.useState<any>(null);
  const [todayStatus, setTodayStatus] = React.useState<TodayAttendanceStatus | null>(null);
  const [attendanceList, setAttendanceList] = React.useState<AttendanceItem[]>([]);
  const [partnersLive, setPartnersLive] = React.useState<PartnerLiveAuditItem[]>([]);
  const [overtimeEntries, setOvertimeEntries] = React.useState<any[]>([]);
  const [summary, setSummary] = React.useState<any>(null);
  const [teamUsers, setTeamUsers] = React.useState<any[]>([]);
  const [activeTab, setActiveTab] = React.useState<"ATTENDANCE" | "OVERTIME">("ATTENDANCE");

  const [isNfcModalOpen, setIsNfcModalOpen] = React.useState(false);
  const [editingRecord, setEditingRecord] = React.useState<AttendanceItem | null>(null);
  const [auditingAttendanceId, setAuditingAttendanceId] = React.useState<string | null>(auditParam);

  const [isLoading, setIsLoading] = React.useState(true);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = React.useState<string>("");
  const [errorMsg, setErrorMsg] = React.useState("");

  // Check In/Out Notes
  const [checkInNotes, setCheckInNotes] = React.useState("");
  const [checkOutNotes, setCheckOutNotes] = React.useState("");

  // Filters
  const [selectedUserFilter, setSelectedUserFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [startDateFilter, setStartDateFilter] = React.useState("");
  const [endDateFilter, setEndDateFilter] = React.useState("");

  const isAuthorizedStatusEditor =
    user?.email?.trim().toLowerCase() === "taikhum@evolix.io";

  React.useEffect(() => {
    if (auditParam) {
      setAuditingAttendanceId(auditParam);
    }
  }, [auditParam]);

  const closeAuditModal = () => {
    setAuditingAttendanceId(null);
    if (auditParam) {
      router.replace("/attendance");
    }
  };

  const fetchUser = async () => {
    try {
      const res = await fetch("/api/auth/me");
      const json = await res.json();
      if (res.ok && json.success) {
        setUser(json.data);
      }
    } catch {
      console.error("Failed to fetch user");
    }
  };

  const fetchTodayStatus = async () => {
    try {
      const res = await fetch("/api/attendance/today", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.success) {
        setTodayStatus(json.data);
      }
    } catch {
      console.error("Failed to fetch today's attendance status");
    }
  };

  const fetchOvertimeEntries = React.useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (selectedUserFilter) params.append("userId", selectedUserFilter);
      const res = await fetch(`/api/attendance/overtime?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.success) {
        setOvertimeEntries(json.data || []);
      }
    } catch {
      console.error("Failed to fetch overtime entries");
    }
  }, [selectedUserFilter]);

  const fetchAttendanceRecords = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedUserFilter) params.append("userId", selectedUserFilter);
      if (statusFilter) params.append("status", statusFilter);
      if (startDateFilter) params.append("startDate", startDateFilter);
      if (endDateFilter) params.append("endDate", endDateFilter);

      const res = await fetch(`/api/attendance?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.success) {
        setAttendanceList(json.data.records);
        setSummary(json.data.summary);
        if (json.data.partnersLive) {
          setPartnersLive(json.data.partnersLive);
        }
      }
    } catch {
      console.error("Failed to fetch attendance list");
    } finally {
      setIsLoading(false);
    }
  }, [selectedUserFilter, statusFilter, startDateFilter, endDateFilter]);

  // Silent background refresh for seamless live updates without UI flicker or stacking polls
  const pollInFlight = React.useRef(false);
  const refreshAttendanceSilently = React.useCallback(async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    try {
      const params = new URLSearchParams();
      if (selectedUserFilter) params.append("userId", selectedUserFilter);
      if (statusFilter) params.append("status", statusFilter);
      if (startDateFilter) params.append("startDate", startDateFilter);
      if (endDateFilter) params.append("endDate", endDateFilter);

      const otParams = new URLSearchParams();
      if (selectedUserFilter) otParams.append("userId", selectedUserFilter);

      const [attRes, todayRes, otRes] = await Promise.all([
        fetch(`/api/attendance?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/attendance/today", { cache: "no-store" }),
        fetch(`/api/attendance/overtime?${otParams.toString()}`, { cache: "no-store" }),
      ]);

      if (attRes.ok) {
        const attJson = await attRes.json();
        if (attJson.success && attJson.data) {
          setAttendanceList(attJson.data.records);
          setSummary(attJson.data.summary);
          if (attJson.data.partnersLive) {
            setPartnersLive(attJson.data.partnersLive);
          }
        }
      }

      if (todayRes.ok) {
        const todayJson = await todayRes.json();
        if (todayJson.success && todayJson.data) {
          setTodayStatus(todayJson.data);
        }
      }

      if (otRes.ok) {
        const otJson = await otRes.json();
        if (otJson.success && otJson.data) {
          setOvertimeEntries(otJson.data);
        }
      }

      const now = new Date();
      setLastRefreshedAt(
        now.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
          timeZone: "Asia/Kolkata",
        })
      );
    } catch {
      // Ignore background fetch errors
    } finally {
      pollInFlight.current = false;
    }
  }, [selectedUserFilter, statusFilter, startDateFilter, endDateFilter]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await refreshAttendanceSilently();
    setIsRefreshing(false);
  };

  const fetchTeamUsers = async () => {
    try {
      const res = await fetch("/api/team");
      const json = await res.json();
      if (res.ok && json.success) {
        setTeamUsers(json.data);
      }
    } catch {
      console.error("Failed to load team users");
    }
  };

  React.useEffect(() => {
    fetchUser();
    fetchTodayStatus();
    fetchTeamUsers();

    const now = new Date();
    setLastRefreshedAt(
      now.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      })
    );
  }, []);

  React.useEffect(() => {
    fetchAttendanceRecords();
    fetchOvertimeEntries();
  }, [fetchAttendanceRecords, fetchOvertimeEntries]);

  // Live Auto-Refresh every 4 seconds
  React.useEffect(() => {
    const timer = setInterval(() => {
      refreshAttendanceSilently();
    }, 4000);
    return () => clearInterval(timer);
  }, [refreshAttendanceSilently]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/attendance/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: checkInNotes || null }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Check-in failed.");
      }
      setCheckInNotes("");
      await refreshAttendanceSilently();
    } catch (err: any) {
      setErrorMsg(err.message || "An error occurred during check-in.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/attendance/check-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: checkOutNotes || null }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Check-out failed.");
      }
      setCheckOutNotes("");
      await refreshAttendanceSilently();
    } catch (err: any) {
      setErrorMsg(err.message || "An error occurred during check-out.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReviewOvertime = async (id: string, status: "APPROVED" | "REJECTED") => {
    try {
      const res = await fetch(`/api/attendance/overtime/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          notes: status === "APPROVED" ? "Verified by Co-Founder" : "Rejected by Co-Founder",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to update overtime status.");
      }
      await refreshAttendanceSilently();
    } catch (err: any) {
      setErrorMsg(err.message || "Overtime review failed.");
    }
  };

  const getStatusBadge = (status: AttendanceStatusType) => {
    switch (status) {
      case "PRESENT":
        return <Badge variant="success" className="font-semibold">Present</Badge>;
      case "HALF_DAY":
        return <Badge variant="warning" className="font-semibold">Half Day</Badge>;
      case "ABSENT":
        return <Badge variant="destructive" className="font-semibold">Absent</Badge>;
      case "LEAVE":
        return <Badge variant="info" className="font-semibold">On Leave</Badge>;
      default:
        return <Badge variant="default" className="font-semibold">{status}</Badge>;
    }
  };

  const formatDuration = (mins: number | null) => formatMinutesCompact(mins);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#ede8df] pb-4 gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">
              Attendance & NFC Smart Engine
            </h1>
            <Badge variant="peach" className="text-[10px]">
              IST (UTC+5:30)
            </Badge>
          </div>
          <p className="text-xs text-stone-500 font-medium mt-1">
            Monitor founder shifts, paid lunch/break limits, post-10 PM overtime, and audit trails.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {/* Live Auto-Refresh Status Pill */}
          <div className="flex items-center gap-1.5 bg-white border border-[#ede8df] px-2.5 py-1.5 rounded-xl text-xs text-stone-600 shadow-xs">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="font-semibold text-[11px] text-stone-700">Live Auto-Sync (4s)</span>
            {lastRefreshedAt && (
              <span className="text-[10px] text-stone-400 hidden sm:inline">• {lastRefreshedAt}</span>
            )}
          </div>

          <Link
            href="/attendance/leave"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[#ede8df] bg-white px-3 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Leave requests
          </Link>

          <Button
            variant="outline"
            size="sm"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="text-xs font-bold border-[#ede8df] text-stone-700 bg-white hover:bg-[#faf8f5] rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-[#c2410c]" : ""}`} />
            <span>Refresh</span>
          </Button>

          {user?.role === "CO_FOUNDER" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsNfcModalOpen(true)}
              className="text-xs font-bold border-[#fed7aa] text-[#c2410c] bg-[#fff7ed] hover:bg-[#ffedd5] rounded-xl flex items-center gap-1.5"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>NFC Desk Tags</span>
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-2xl font-medium flex items-center space-x-2">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* IN-PAGE NFC TAP SCANNER */}
      <NfcTapScanner
        currentUser={user}
        onAttendanceUpdated={refreshAttendanceSilently}
      />

      {/* TODAY CHECK-IN / CHECK-OUT & LIVE BREAK/OVERTIME TRACKERS */}
      <div className="bg-gradient-to-br from-[#201d1a] via-[#2a241f] to-[#201d1a] text-white rounded-3xl p-6 shadow-xs border border-[#3d3731]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 flex-1">
            <div className="flex items-center space-x-2 text-[#fed7aa] font-bold text-xs uppercase tracking-wider">
              <Calendar className="h-4 w-4" />
              <span>Active Workday (6:00 AM IST Anchor)</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
                timeZone: "Asia/Kolkata",
              })}
            </h2>

            <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
              {todayStatus?.hasCheckedIn && (
                <span className="bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-xl border border-emerald-500/30 font-semibold flex items-center gap-1.5">
                  <LogIn className="h-3.5 w-3.5" />
                  Checked In: {todayStatus.checkInTime}
                </span>
              )}

              {todayStatus?.hasCheckedOut && (
                <span className="bg-[#fff7ed]/20 text-[#fed7aa] px-3 py-1 rounded-xl border border-[#fed7aa]/30 font-semibold flex items-center gap-1.5">
                  <LogOut className="h-3.5 w-3.5" />
                  Checked Out: {todayStatus.checkOutTime} ({formatDuration(todayStatus.durationMinutes)})
                </span>
              )}

              {todayStatus?.currentState && getStateBadge(todayStatus.currentState)}
              {todayStatus?.status && getStatusBadge(todayStatus.status)}
            </div>

            {/* Live Progress Bars & Overtime Counter */}
            {todayStatus?.hasCheckedIn && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-[11px]">
                <div className="bg-[#1c1917]/90 border border-[#3d3731] px-3.5 py-2.5 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between text-stone-300 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Utensils className="h-3.5 w-3.5 text-amber-400" />
                      Paid Lunch (60m)
                    </span>
                  </div>
                  <LunchProgressBar
                    usedMinutes={todayStatus.lunchMinutesUsed || 0}
                    limitMinutes={60}
                    hasTakenLunchToday={todayStatus.hasTakenLunchToday}
                    isOngoing={todayStatus.currentState === "ON_LUNCH"}
                    darkTheme
                  />
                </div>

                <div className="bg-[#1c1917]/90 border border-[#3d3731] px-3.5 py-2.5 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between text-stone-300 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Coffee className="h-3.5 w-3.5 text-sky-400" />
                      Short Breaks (30m)
                    </span>
                  </div>
                  <LunchProgressBar
                    usedMinutes={todayStatus.breakMinutesUsed || 0}
                    limitMinutes={30}
                    isOngoing={todayStatus.currentState === "ON_BREAK"}
                    darkTheme
                  />
                </div>

                <div className="bg-[#1c1917]/90 border border-indigo-500/30 px-3.5 py-2.5 rounded-2xl flex flex-col justify-between space-y-2">
                  <div className="flex items-center justify-between text-indigo-300 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-indigo-400" />
                      Overtime (Post-10 PM)
                    </span>
                  </div>
                  <div>
                    {todayStatus.overtimeActiveSince || (todayStatus.overtimeMinutes || 0) > 0 ? (
                      <LiveOvertimeCounter
                        activeSince={todayStatus.overtimeActiveSince}
                        baseMinutes={todayStatus.overtimeMinutes || 0}
                      />
                    ) : (
                      <span className="text-[11px] text-stone-400 font-medium">
                        0m (Scan Desk Tag after 10 PM IST)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Action Widget (With Next-Day Sign-In Lock) */}
          <div className="bg-[#2e2925] p-4 rounded-2xl border border-[#3d3731] w-full lg:w-auto min-w-[290px]">
            {!todayStatus?.hasCheckedIn ? (
              todayStatus?.canCheckInToday === false ? (
                <div className="text-center py-3 px-2 space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-300 flex items-center justify-center mx-auto">
                    <Lock className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-amber-200 block">
                    Next-Day Sign-In Locked
                  </span>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    {todayStatus.checkInBlockedReason ||
                      "Regular check-in unlocks at 6:00 AM IST. After 10:00 PM IST, tap your Desk NFC tag for Overtime."}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleCheckIn} className="space-y-3">
                  <Input
                    placeholder="Optional check-in notes..."
                    value={checkInNotes}
                    onChange={(e) => setCheckInNotes(e.target.value)}
                    className="bg-[#201d1a] border-[#3d3731] text-white text-xs placeholder:text-stone-500 rounded-xl"
                  />
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    variant="primary"
                    className="w-full font-bold h-10 text-xs rounded-xl"
                  >
                    <LogIn className="h-4 w-4 mr-2" />
                    {isSubmitting ? "Checking in..." : "Check In Now"}
                  </Button>
                </form>
              )
            ) : !todayStatus?.hasCheckedOut ? (
              <form onSubmit={handleCheckOut} className="space-y-3">
                <Input
                  placeholder="Optional check-out notes..."
                  value={checkOutNotes}
                  onChange={(e) => setCheckOutNotes(e.target.value)}
                  className="bg-[#201d1a] border-[#3d3731] text-white text-xs placeholder:text-stone-500 rounded-xl"
                />
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold h-10 text-xs rounded-xl shadow-xs"
                >
                  <LogOut className="h-4 w-4 mr-2" />
                  {isSubmitting ? "Checking out..." : "Check Out"}
                </Button>
              </form>
            ) : (
              <div className="text-center py-2 space-y-1.5">
                <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
                <span className="text-xs font-bold text-stone-200 block">
                  Shift Completed ({todayStatus.checkInTime} → {todayStatus.checkOutTime})
                </span>
                <span className="text-[10px] text-stone-400 block">
                  Next-day check-in opens at 6:00 AM IST. Tap Desk Tag after 10 PM only for Overtime.
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FOUNDERS LIVE PARTNER AUDIT BOARD (Co-Founders Only) */}
      {user?.role === "CO_FOUNDER" && partnersLive.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-orange-600" />
              Founders Live Today — Partner Audit & Break Tracker
            </h3>
            <span className="text-[11px] text-stone-500">
              Full visibility across Qusai, Saifuddin & Taikhum
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {partnersLive.map((p) => (
              <div
                key={p.userId}
                className={`p-4 rounded-2xl border bg-white shadow-xs space-y-3 ${
                  p.lunchOverageMinutes > 0 || p.hasFlaggedIntervals
                    ? "border-rose-300 ring-1 ring-rose-200"
                    : "border-[#ede8df]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-stone-900">{p.name}</span>
                      {getStateBadge(p.currentState)}
                    </div>
                    <span className="text-[10px] text-stone-400 block mt-0.5">{p.email}</span>
                  </div>

                  {p.attendanceId && (
                    <button
                      onClick={() => setAuditingAttendanceId(p.attendanceId)}
                      className="text-[11px] font-bold text-orange-700 hover:text-orange-900 bg-orange-50 px-2 py-1 rounded-lg border border-orange-200 flex items-center gap-1"
                    >
                      <History className="h-3 w-3" />
                      Audit
                    </button>
                  )}
                </div>

                <div className="text-[11px] text-stone-600 flex items-center justify-between">
                  <span>
                    In:{" "}
                    <strong>
                      {p.checkIn
                        ? new Date(p.checkIn).toLocaleTimeString("en-US", {
                            timeZone: "Asia/Kolkata",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : "—"}
                    </strong>
                  </span>
                  <span>
                    Out:{" "}
                    <strong>
                      {p.checkOut
                        ? new Date(p.checkOut).toLocaleTimeString("en-US", {
                            timeZone: "Asia/Kolkata",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : "Active"}
                    </strong>
                  </span>
                </div>

                {/* Color Coded Metrics + Red Lunch Progress Bar */}
                <div className="space-y-2 pt-1 border-t border-stone-100">
                  <div>
                    <span className="text-[10px] font-semibold text-stone-500 block mb-1">
                      Lunch Used (1h limit — turns red if exceeded)
                    </span>
                    <LunchProgressBar
                      usedMinutes={p.lunchMinutesUsed}
                      limitMinutes={60}
                      hasTakenLunchToday={p.hasTakenLunchToday}
                      isOngoing={p.currentState === "ON_LUNCH"}
                    />
                  </div>

                  <ActivityColorBadges
                    regularMinutes={p.regularMinutes}
                    lunchMinutes={p.lunchMinutesUsed}
                    lunchOverageMinutes={p.lunchOverageMinutes}
                    breakMinutes={p.breakMinutesUsed}
                    breakOverageMinutes={p.breakOverageMinutes}
                    overtimeMinutes={p.overtimeMinutes}
                    overtimeActiveSince={p.overtimeActiveSince}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TABS: ATTENDANCE AUDIT LOG vs OVERTIME LEDGER */}
      <div className="flex items-center gap-2 border-b border-[#ede8df] pb-2">
        <button
          onClick={() => setActiveTab("ATTENDANCE")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "ATTENDANCE"
              ? "bg-stone-900 text-white shadow-xs"
              : "bg-white border border-[#ede8df] text-stone-600 hover:bg-stone-50"
          }`}
        >
          Attendance & Activity Report
        </button>
        <button
          onClick={() => setActiveTab("OVERTIME")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            activeTab === "OVERTIME"
              ? "bg-indigo-700 text-white shadow-xs"
              : "bg-white border border-[#ede8df] text-stone-600 hover:bg-stone-50"
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Overtime Ledger (Post-10 PM)</span>
          {overtimeEntries.length > 0 && (
            <Badge variant="outline" className="text-[9px] bg-white/90 text-indigo-800 border-indigo-200">
              {overtimeEntries.length}
            </Badge>
          )}
        </button>
      </div>

      {activeTab === "OVERTIME" ? (
        <div className="overflow-x-auto border border-[#ede8df] rounded-3xl bg-white shadow-xs">
          {overtimeEntries.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="No Overtime Entries Recorded"
                description="Scanning a Desk NFC tag after 10:00 PM IST starts verified Overtime tracking here."
                icon="clock"
              />
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#faf8f5] text-stone-600 font-semibold border-b border-[#ede8df]">
                  <th className="py-3.5 px-4">Team Member</th>
                  <th className="py-3.5 px-4">Workday</th>
                  <th className="py-3.5 px-4">Start → End (IST)</th>
                  <th className="py-3.5 px-4">Duration Counter</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Notes</th>
                  {user?.role === "CO_FOUNDER" && <th className="py-3.5 px-4 text-right">Review</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df]">
                {overtimeEntries.map((ot) => {
                  const isLive = !ot.endTime;
                  return (
                    <tr key={ot.id} className="hover:bg-[#faf8f5]">
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-stone-900 block">{ot.userName || "Member"}</span>
                        <span className="text-[10px] text-stone-400">{ot.userEmail}</span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-stone-700">{formatDate(ot.date)}</td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-stone-700">
                        {new Date(ot.startTime).toLocaleTimeString("en-US", {
                          timeZone: "Asia/Kolkata",
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: true,
                        })}{" "}
                        →{" "}
                        {ot.endTime
                          ? new Date(ot.endTime).toLocaleTimeString("en-US", {
                              timeZone: "Asia/Kolkata",
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: true,
                            })
                          : "LIVE"}
                      </td>
                      <td className="py-3.5 px-4">
                        <LiveOvertimeCounter
                          activeSince={isLive ? ot.startTime : null}
                          baseMinutes={ot.durationMinutes || 0}
                          compact
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge
                          variant={
                            ot.approvalStatus === "APPROVED"
                              ? "success"
                              : ot.approvalStatus === "REJECTED"
                              ? "destructive"
                              : "warning"
                          }
                          className="text-[10px] font-bold"
                        >
                          {ot.approvalStatus.replace("_", " ")}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-stone-500 text-[11px] max-w-xs truncate">
                        {ot.notes || "—"}
                      </td>
                      {user?.role === "CO_FOUNDER" && (
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {ot.attendanceId && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setAuditingAttendanceId(ot.attendanceId)}
                              className="h-7 px-2 text-[11px] text-orange-700"
                            >
                              <History className="h-3 w-3 mr-1" />
                              Shift
                            </Button>
                          )}
                          {ot.approvalStatus === "PENDING_APPROVAL" && !isLive && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleReviewOvertime(ot.id, "APPROVED")}
                                className="h-7 px-2 text-[11px] border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                              >
                                <ThumbsUp className="h-3 w-3 mr-1" />
                                Approve
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleReviewOvertime(ot.id, "REJECTED")}
                                className="h-7 px-2 text-[11px] border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
                              >
                                <ThumbsDown className="h-3 w-3 mr-1" />
                                Reject
                              </Button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
                <span className="text-[10px] text-stone-400 font-semibold uppercase block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter ? "Filtered Records" : "Total Team"}
                </span>
                <span className="text-xl font-black text-stone-900 block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter
                    ? summary.totalRecords
                    : (summary.totalActiveTeam ?? summary.totalRecords)}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
                <span className="text-[10px] text-emerald-600 font-semibold uppercase block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter ? "Present Records" : "Present Today"}
                </span>
                <span className="text-xl font-black text-emerald-700 block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter
                    ? summary.presentCount
                    : (summary.presentToday ?? summary.presentCount)}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
                <span className="text-[10px] text-[#c2410c] font-semibold uppercase block">Half Day</span>
                <span className="text-xl font-black text-[#c2410c] block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter
                    ? summary.halfDayCount
                    : (summary.halfDayToday ?? summary.halfDayCount)}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
                <span className="text-[10px] text-rose-600 font-semibold uppercase block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter ? "Absent Records" : "Pending / Absent"}
                </span>
                <span className="text-xl font-black text-rose-700 block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter
                    ? summary.absentCount
                    : (summary.absentToday ?? summary.absentCount)}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
                <span className="text-[10px] text-stone-500 font-semibold uppercase block">On Leave</span>
                <span className="text-xl font-black text-stone-800 block">
                  {selectedUserFilter || statusFilter || startDateFilter || endDateFilter
                    ? summary.leaveCount
                    : (summary.leaveToday ?? summary.leaveCount)}
                </span>
              </div>
            </div>
          )}

          {/* Filter Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-[#ede8df] shadow-xs">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {user?.role === "CO_FOUNDER" && (
                <Select
                  value={selectedUserFilter}
                  onChange={(e) => setSelectedUserFilter(e.target.value)}
                  options={teamUsers.map((u) => ({
                    label: `${u.name} (${u.role})`,
                    value: u.id,
                  }))}
                  placeholder="All Team Members"
                  className="w-48 text-xs rounded-xl border-[#ede8df]"
                />
              )}

              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "Present", value: "PRESENT" },
                  { label: "Half Day", value: "HALF_DAY" },
                  { label: "Absent", value: "ABSENT" },
                  { label: "Leave", value: "LEAVE" },
                ]}
                placeholder="All Statuses"
                className="w-36 text-xs rounded-xl border-[#ede8df]"
              />

              <Input
                type="date"
                value={startDateFilter}
                onChange={(e) => setStartDateFilter(e.target.value)}
                placeholder="Start Date"
                className="w-36 text-xs rounded-xl border-[#ede8df]"
              />

              <Input
                type="date"
                value={endDateFilter}
                onChange={(e) => setEndDateFilter(e.target.value)}
                placeholder="End Date"
                className="w-36 text-xs rounded-xl border-[#ede8df]"
              />
            </div>

            <div className="flex items-center space-x-2">
              {(selectedUserFilter || statusFilter || startDateFilter || endDateFilter) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedUserFilter("");
                    setStatusFilter("");
                    setStartDateFilter("");
                    setEndDateFilter("");
                  }}
                  className="text-xs text-stone-500 hover:text-stone-900 rounded-xl"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          </div>

          {/* Attendance Records Table */}
          {isLoading ? (
            <LoadingState label="Loading attendance logs..." />
          ) : attendanceList.length === 0 ? (
            <EmptyState
              title="No Attendance Records Found"
              description="Checked-in attendance logs will appear here."
              icon="calendar"
            />
          ) : (
            <div className="overflow-x-auto border border-[#ede8df] rounded-3xl bg-white shadow-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#faf8f5] text-stone-600 font-semibold border-b border-[#ede8df]">
                    <th className="py-3.5 px-4">Team Member</th>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Check-In / Out</th>
                    <th className="py-3.5 px-4">State & Activity Breakdown</th>
                    <th className="py-3.5 px-4">Lunch Bar (1h)</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Audit & Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ede8df]">
                  {attendanceList.map((rec) => (
                    <tr
                      key={rec.id}
                      className={`hover:bg-[#faf8f5] transition-colors ${
                        (rec.lunchOverageMinutes || 0) > 0 ? "bg-rose-50/30" : ""
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-stone-900 block">{rec.user.name}</span>
                        <span className="text-[10px] text-stone-400">{rec.user.email}</span>
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-stone-700 whitespace-nowrap">
                        {formatDate(rec.date)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-[11px]">
                        <div className="font-semibold text-emerald-700">
                          In:{" "}
                          {rec.checkIn
                            ? new Date(rec.checkIn).toLocaleTimeString("en-US", {
                                timeZone: "Asia/Kolkata",
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: true,
                              })
                            : "—"}
                        </div>
                        <div className="text-stone-600">
                          Out:{" "}
                          {rec.checkOut
                            ? new Date(rec.checkOut).toLocaleTimeString("en-US", {
                                timeZone: "Asia/Kolkata",
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: true,
                              })
                            : "Active"}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 space-y-1.5 min-w-[230px]">
                        <div>{getStateBadge(rec.currentState)}</div>
                        <ActivityColorBadges
                          regularMinutes={rec.regularMinutes}
                          lunchMinutes={rec.lunchMinutes}
                          lunchOverageMinutes={rec.lunchOverageMinutes}
                          breakMinutes={rec.breakMinutes}
                          breakOverageMinutes={rec.breakOverageMinutes}
                          overtimeMinutes={rec.overtimeMinutes}
                          overtimeActiveSince={rec.overtimeActiveSince}
                        />
                      </td>

                      <td className="py-3.5 px-4">
                        <LunchProgressBar
                          usedMinutes={rec.lunchMinutes}
                          limitMinutes={60}
                          isOngoing={rec.currentState === "ON_LUNCH"}
                          compact
                        />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">{getStatusBadge(rec.status)}</td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        {user?.role === "CO_FOUNDER" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setAuditingAttendanceId(rec.id)}
                            className={`h-7 px-2.5 text-[11px] font-bold rounded-lg ${
                              rec.hasAuditHistory || rec.hasFlaggedIntervals
                                ? "border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100"
                                : "border-stone-200 text-stone-700 hover:bg-stone-100"
                            }`}
                          >
                            <History className="h-3 w-3 mr-1" />
                            Audit
                          </Button>
                        )}

                        {isAuthorizedStatusEditor && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingRecord(rec)}
                            className="h-7 px-2.5 text-[11px] font-bold rounded-lg border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                            title="Restricted to taikhum@evolix.io"
                          >
                            <Edit3 className="h-3 w-3 mr-1" />
                            Edit Status
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {user?.role === "CO_FOUNDER" && (
        <>
          <NfcTagManagementModal
            isOpen={isNfcModalOpen}
            onClose={() => setIsNfcModalOpen(false)}
            teamUsers={teamUsers}
          />

          <AttendanceAuditTrailModal
            isOpen={!!auditingAttendanceId}
            attendanceId={auditingAttendanceId}
            onClose={closeAuditModal}
          />
        </>
      )}

      {isAuthorizedStatusEditor && (
        <EditAttendanceStatusModal
          isOpen={!!editingRecord}
          record={editingRecord}
          onClose={() => setEditingRecord(null)}
          onSaved={refreshAttendanceSilently}
        />
      )}
    </div>
  );
}

export default function AttendancePage() {
  return (
    <React.Suspense fallback={<LoadingState label="Loading Attendance Workspace..." />}>
      <AttendanceDashboardInner />
    </React.Suspense>
  );
}
