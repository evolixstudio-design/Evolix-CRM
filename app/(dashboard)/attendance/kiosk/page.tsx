"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  QrCode,
  Clock,
  Sparkles,
  Users,
  CheckCircle2,
  LogIn,
  LogOut,
  RefreshCw,
  Maximize,
  Minimize,
  Building2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function OfficeAttendanceKioskPage() {
  const [qrDataUrl, setQrDataUrl] = React.useState<string>("");
  const [currentTime, setCurrentTime] = React.useState<string>("");
  const [currentDate, setCurrentDate] = React.useState<string>("");
  const [recentAttendees, setRecentAttendees] = React.useState<any[]>([]);
  const [stats, setStats] = React.useState<{ present: number; total: number }>({ present: 0, total: 0 });
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  // Live IST Clock
  React.useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("en-US", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
      setCurrentDate(
        now.toLocaleDateString("en-US", {
          timeZone: "Asia/Kolkata",
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fetch QR Code and Today's Attendance Ticker
  const loadKioskData = React.useCallback(async () => {
    try {
      // 1. Get QR Token
      const qrRes = await fetch("/api/attendance/qr-token");
      const qrJson = await qrRes.json();
      if (qrJson.success && qrJson.data) {
        const dataUrl = await QRCode.toDataURL(qrJson.data.scanUrl, {
          width: 600,
          margin: 2,
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
          errorCorrectionLevel: "H",
        });
        setQrDataUrl(dataUrl);
      }

      // 2. Get Today's Live Attendance
      const attRes = await fetch("/api/attendance?limit=20");
      const attJson = await attRes.json();
      if (attJson.success && attJson.data) {
        const records = attJson.data.records || [];
        setRecentAttendees(records);
        const presentCount = records.filter((r: any) => r.checkIn && !r.checkOut).length;
        setStats({ present: presentCount, total: records.length });
      }
    } catch (err) {
      console.error("Failed to load kiosk data:", err);
    }
  }, []);

  React.useEffect(() => {
    loadKioskData();
    const interval = setInterval(loadKioskData, 10000); // refresh every 10s
    return () => clearInterval(interval);
  }, [loadKioskData]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090f1d] text-white flex flex-col justify-between p-6 sm:p-10 select-none overflow-hidden relative">
      {/* Ambient background glows */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header */}
      <div className="flex items-center justify-between z-10 border-b border-slate-800/80 pb-6">
        <div className="flex items-center space-x-4">
          <img src="/logo.jpg" alt="Evolix OS" className="h-12 w-12 rounded-2xl shadow-lg border border-teal-500/30 object-contain" />
          <div>
            <h1 className="text-xl font-black tracking-wider text-white flex items-center gap-2">
              EVOLIX OS
              <Badge variant="default" className="bg-teal-500/20 text-teal-300 border-teal-500/30 text-[10px]">
                OFFICE KIOSK
              </Badge>
            </h1>
            <p className="text-xs text-slate-400 font-medium">Digital Agency • Automated Attendance Terminal</p>
          </div>
        </div>

        {/* Live Clock */}
        <div className="flex items-center space-x-6">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-slate-400 font-medium">{currentDate}</p>
            <p className="text-2xl font-black font-mono text-teal-400 tracking-tight">{currentTime || "--:--:--"}</p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={toggleFullscreen}
            className="border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white text-xs"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 my-auto py-8 z-10 items-center max-w-7xl mx-auto w-full">
        {/* Left Column: QR Code Display */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center space-y-6">
          <div className="relative rounded-3xl bg-white p-8 shadow-2xl border-4 border-teal-500/40 shadow-teal-500/10 group">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Evolix Office QR" className="h-72 w-72 sm:h-80 sm:w-80 object-contain rounded-2xl" />
            ) : (
              <div className="h-72 w-72 sm:h-80 sm:w-80 flex items-center justify-center">
                <RefreshCw className="h-8 w-8 animate-spin text-slate-900" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-4 flex justify-center">
              <span className="rounded-full bg-slate-950 px-4 py-1 text-xs font-black text-teal-400 shadow-xl border border-teal-500/30">
                POINT PHONE CAMERA
              </span>
            </div>
          </div>

          <div className="text-center space-y-1 max-w-md">
            <h2 className="text-lg font-bold text-white">Scan to Check-In & Check-Out</h2>
            <p className="text-xs text-slate-400">
              Scan on entry to mark <strong>Check-In</strong>. Scan when leaving to mark <strong>Check-Out</strong>.
            </p>
          </div>
        </div>

        {/* Right Column: Live Attendance Ticker & Present Team */}
        <div className="lg:col-span-5 space-y-4">
          {/* Status Counter */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
              <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-1">
                <Building2 className="h-4 w-4" />
                <span>Currently In Office</span>
              </div>
              <p className="text-3xl font-black text-white">{stats.present}</p>
            </div>

            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
              <div className="flex items-center space-x-2 text-teal-400 text-xs font-bold uppercase tracking-wider mb-1">
                <Users className="h-4 w-4" />
                <span>Total Checked-In</span>
              </div>
              <p className="text-3xl font-black text-teal-400">{stats.total}</p>
            </div>
          </div>

          {/* Recent Activity Card */}
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Sparkles className="h-4 w-4 text-teal-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">Today&apos;s Office Activity</h3>
              </div>
              <Badge variant="default" className="bg-teal-500/20 text-teal-300 text-[10px]">
                Live Feed
              </Badge>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {recentAttendees.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No attendance records yet for today. Be the first to scan!
                </div>
              ) : (
                recentAttendees.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl bg-slate-950/60 border border-slate-800/80 p-2.5 transition-all"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-500/20 text-teal-300 font-bold text-xs">
                        {item.user.name.charAt(0)}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">{item.user.name}</p>
                        <p className="text-[10px] text-slate-400">
                          {item.checkIn ? `In: ${new Date(item.checkIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "—"}
                          {item.checkOut ? ` • Out: ${new Date(item.checkOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : " • Active in office"}
                        </p>
                      </div>
                    </div>

                    <Badge
                      variant={item.checkOut ? "secondary" : "default"}
                      className={`text-[10px] ${
                        !item.checkOut ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" : ""
                      }`}
                    >
                      {item.checkOut ? "Checked Out" : "In Office"}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Footer */}
      <div className="border-t border-slate-800/80 pt-4 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 z-10">
        <p>Evolix OS Agency Operating System • Asia/Kolkata Timezone (IST)</p>
        <p className="mt-1 sm:mt-0 font-medium text-slate-400">Press ESC or Exit Fullscreen to return</p>
      </div>
    </div>
  );
}
