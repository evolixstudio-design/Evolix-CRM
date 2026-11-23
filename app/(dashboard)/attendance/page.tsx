"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import Link from "next/link";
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
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { AttendanceItem, TodayAttendanceStatus, AttendanceStatusType } from "@/types/attendance";
import { formatDate } from "@/lib/utils";
import { NfcTagManagementModal } from "@/components/attendance/nfc-tag-management-modal";
import { NfcTapScanner } from "@/components/attendance/nfc-tap-scanner";

export default function AttendancePage() {
  const [user, setUser] = React.useState<any>(null);
  const [todayStatus, setTodayStatus] = React.useState<TodayAttendanceStatus | null>(null);
  const [attendanceList, setAttendanceList] = React.useState<AttendanceItem[]>([]);
  const [summary, setSummary] = React.useState<any>(null);
  const [teamUsers, setTeamUsers] = React.useState<any[]>([]);
  const [isNfcModalOpen, setIsNfcModalOpen] = React.useState(false);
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
      const res = await fetch("/api/attendance/today");
      const json = await res.json();
      if (res.ok && json.success) {
        setTodayStatus(json.data);
      }
    } catch {
      console.error("Failed to fetch today's attendance status");
    }
  };

  const fetchAttendanceRecords = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedUserFilter) params.append("userId", selectedUserFilter);
      if (statusFilter) params.append("status", statusFilter);
      if (startDateFilter) params.append("startDate", startDateFilter);
      if (endDateFilter) params.append("endDate", endDateFilter);

      const res = await fetch(`/api/attendance?${params.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setAttendanceList(json.data.records);
        setSummary(json.data.summary);
      }
    } catch {
      console.error("Failed to fetch attendance list");
    } finally {
      setIsLoading(false);
    }
  }, [selectedUserFilter, statusFilter, startDateFilter, endDateFilter]);

  // Silent background refresh for seamless live updates without UI flicker
  const refreshAttendanceSilently = React.useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (selectedUserFilter) params.append("userId", selectedUserFilter);
      if (statusFilter) params.append("status", statusFilter);
      if (startDateFilter) params.append("startDate", startDateFilter);
      if (endDateFilter) params.append("endDate", endDateFilter);

      const [attRes, todayRes] = await Promise.all([
        fetch(`/api/attendance?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/attendance/today", { cache: "no-store" }),
      ]);

      if (attRes.ok) {
        const attJson = await attRes.json();
        if (attJson.success && attJson.data) {
          setAttendanceList(attJson.data.records);
          setSummary(attJson.data.summary);
        }
      }

      if (todayRes.ok) {
        const todayJson = await todayRes.json();
        if (todayJson.success && todayJson.data) {
          setTodayStatus(todayJson.data);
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
  }, [fetchAttendanceRecords]);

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
      await fetchTodayStatus();
      await fetchAttendanceRecords();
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
      await fetchTodayStatus();
      await fetchAttendanceRecords();
    } catch (err: any) {
      setErrorMsg(err.message || "An error occurred during check-out.");
    } finally {
      setIsSubmitting(false);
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

  const formatDuration = (mins: number | null) => {
    if (mins === null || mins === undefined) return "—";
    const hrs = Math.floor(mins / 60);
    const remainingMins = mins % 60;
    return `${hrs}h ${remainingMins}m`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#ede8df] pb-4 gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Attendance & NFC Smart Engine</h1>
            <Badge variant="peach" className="text-[10px]">
              IST (UTC+5:30)
            </Badge>
          </div>
          <p className="text-xs text-stone-500 font-medium mt-1">
            Record your arrival and departure, review attendance, and request leave.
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

          <Link href="/attendance/leave" className="inline-flex min-h-[44px] items-center rounded-xl border border-[#ede8df] bg-white px-3 text-sm font-medium text-stone-700 hover:bg-stone-50">Leave requests</Link>
          {/* Manual Refresh Button */}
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

      {/* IN-PAGE NFC TAP SCANNER (Pilot Nov 19 - Zero Redirects) */}
      <NfcTapScanner
        currentUser={user}
        onAttendanceUpdated={() => {
          fetchTodayStatus();
          fetchAttendanceRecords();
        }}
      />

      {/* TODAY CHECK-IN / CHECK-OUT ACTION WIDGET */}
      <div className="bg-gradient-to-br from-[#201d1a] via-[#2a241f] to-[#201d1a] text-white rounded-3xl p-6 shadow-xs border border-[#3d3731]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-[#fed7aa] font-bold text-xs uppercase tracking-wider">
              <Calendar className="h-4 w-4" />
              <span>Today in Asia/Kolkata (IST)</span>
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

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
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

              {todayStatus?.currentState && (
                <span
                  className={`px-3 py-1 rounded-xl border font-bold text-xs flex items-center gap-1.5 ${
                    todayStatus.currentState === "WORKING"
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                      : todayStatus.currentState === "ON_LUNCH"
                      ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                      : todayStatus.currentState === "ON_BREAK"
                      ? "bg-sky-500/20 text-sky-300 border-sky-500/30"
                      : todayStatus.currentState === "OVERTIME_WORKING"
                      ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/30"
                      : "bg-stone-500/20 text-stone-300 border-stone-500/30"
                  }`}
                >
                  {todayStatus.currentState === "ON_LUNCH" && <Utensils className="h-3.5 w-3.5" />}
                  {todayStatus.currentState === "ON_BREAK" && <Coffee className="h-3.5 w-3.5" />}
                  {todayStatus.currentState === "OVERTIME_WORKING" && <Clock className="h-3.5 w-3.5" />}
                  <span>State: {todayStatus.currentState.replace("_", " ")}</span>
                </span>
              )}

              {todayStatus?.status && getStatusBadge(todayStatus.status)}
            </div>

            {/* Smart Allowance Trackers (Lunch 60m, Break 30m) */}
            {todayStatus?.hasCheckedIn && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-[11px]">
                <div className="bg-[#1c1917]/80 border border-[#3d3731] px-3 py-2 rounded-xl flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-stone-300">
                    <Utensils className="h-3.5 w-3.5 text-amber-400" />
                    Paid Lunch (60m):
                  </span>
                  <span className="font-bold text-amber-300">
                    {todayStatus.hasTakenLunchToday
                      ? `${todayStatus.lunchMinutesUsed || 0}m used (Completed • 1/1 taken)`
                      : `${todayStatus.lunchMinutesUsed || 0}m used (${todayStatus.lunchMinutesRemaining ?? 60}m left)`}
                  </span>
                </div>
                <div className="bg-[#1c1917]/80 border border-[#3d3731] px-3 py-2 rounded-xl flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-stone-300">
                    <Coffee className="h-3.5 w-3.5 text-sky-400" />
                    Paid Breaks (30m):
                  </span>
                  <span className="font-bold text-sky-300">
                    {todayStatus.breakMinutesUsed || 0}m used ({todayStatus.breakMinutesRemaining ?? 30}m left)
                  </span>
                </div>
              </div>
            )}

            <p className="text-[11px] text-stone-400 pt-1">
              {user?.role === "CO_FOUNDER"
                ? "Co-Founder Policy: Present upon check-in (founder standard)."
                : "Intern Policy: Check-in before 12:00 PM = Present; Check-in after 12:00 PM = Half Day."}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="bg-[#2e2925] p-4 rounded-2xl border border-[#3d3731] w-full md:w-auto min-w-[280px]">
            {!todayStatus?.hasCheckedIn ? (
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
              <div className="text-center py-2 space-y-1">
                <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-1" />
                <span className="text-xs font-bold text-stone-200 block">Attendance Completed Today</span>
                <span className="text-[10px] text-stone-400 block">
                  Checked in at {todayStatus.checkInTime} • Out at {todayStatus.checkOutTime}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SUMMARY STATS & FILTERS */}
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
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Check-In</th>
                  <th className="py-3.5 px-4">Check-Out</th>
                  <th className="py-3.5 px-4">Duration</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df]">
                {attendanceList.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#faf8f5] transition-colors">
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-stone-900 block">{rec.user.name}</span>
                      <span className="text-[10px] text-stone-400">{rec.user.email}</span>
                    </td>

                    <td className="py-3.5 px-4">
                      <Badge
                        variant={rec.user.role === "CO_FOUNDER" ? "peach" : "secondary"}
                        className="text-[10px] px-2 py-0.5"
                      >
                        {rec.user.role === "CO_FOUNDER" ? "Co-Founder" : "Intern"}
                      </Badge>
                    </td>

                    <td className="py-3.5 px-4 font-semibold text-stone-700">{formatDate(rec.date)}</td>

                    <td className="py-3.5 px-4 font-medium text-emerald-700">
                      {rec.checkIn
                        ? new Date(rec.checkIn).toLocaleTimeString("en-US", {
                            timeZone: "Asia/Kolkata",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : "—"}
                    </td>

                    <td className="py-3.5 px-4 font-medium text-stone-700">
                      {rec.checkOut
                        ? new Date(rec.checkOut).toLocaleTimeString("en-US", {
                            timeZone: "Asia/Kolkata",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : "—"}
                    </td>

                    <td className="py-3.5 px-4 font-bold text-stone-800">{formatDuration(rec.durationMinutes)}</td>

                    <td className="py-3.5 px-4">{getStatusBadge(rec.status)}</td>

                    <td className="py-3.5 px-4 text-stone-500 text-[11px] max-w-xs truncate">
                      {rec.notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {user?.role === "CO_FOUNDER" && (
        <NfcTagManagementModal
          isOpen={isNfcModalOpen}
          onClose={() => setIsNfcModalOpen(false)}
          teamUsers={teamUsers}
        />
      )}
    </div>
  );
}
