"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  QrCode,
  Download,
  Copy,
  Check,
  Maximize2,
  RefreshCw,
  Clock,
  Sparkles,
  ShieldCheck,
  Smartphone,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";

interface OfficeQrModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function OfficeQrModal({ isOpen, onClose }: OfficeQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = React.useState<string>("");
  const [scanUrl, setScanUrl] = React.useState<string>("");
  const [token, setToken] = React.useState<string>("");
  const [isLoading, setIsLoading] = React.useState(true);
  const [copied, setCopied] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState<string>("");

  const fetchTokenAndGenerateQr = React.useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/attendance/qr-token");
      const json = await res.json();
      if (json.success && json.data) {
        const url = json.data.scanUrl;
        setScanUrl(url);
        setToken(json.data.token);

        const dataUrl = await QRCode.toDataURL(url, {
          width: 480,
          margin: 2,
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
          errorCorrectionLevel: "H",
        });
        setQrDataUrl(dataUrl);
      }
    } catch (err) {
      console.error("Failed to generate QR code:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (isOpen) {
      fetchTokenAndGenerateQr();
    }
  }, [isOpen, fetchTokenAndGenerateQr]);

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
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleCopy = () => {
    navigator.clipboard.writeText(scanUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `evolix-office-attendance-qr.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePrint = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Evolix OS - Office Attendance QR</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              text-align: center;
              padding: 40px;
              color: #0f172a;
              background: #fff;
            }
            .card {
              max-width: 480px;
              margin: 0 auto;
              border: 2px solid #0f172a;
              border-radius: 24px;
              padding: 36px;
            }
            h1 { font-size: 28px; font-weight: 800; margin: 0 0 4px; letter-spacing: -0.5px; }
            p { font-size: 14px; color: #475569; margin: 0 0 24px; }
            img { width: 300px; height: 300px; margin: 0 auto; display: block; }
            .badge {
              display: inline-block;
              background: #0f172a;
              color: #fff;
              padding: 6px 16px;
              border-radius: 9999px;
              font-size: 12px;
              font-weight: 700;
              margin-top: 24px;
            }
            .instructions {
              margin-top: 20px;
              font-size: 13px;
              color: #334155;
              line-height: 1.6;
            }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>EVOLIX OS</h1>
            <p>Office Attendance • Check-In & Check-Out</p>
            <img src="${qrDataUrl}" alt="Office QR Code" />
            <div class="badge">SCAN WITH PHONE CAMERA</div>
            <div class="instructions">
              1. Scan when entering office to <strong>Check-In</strong><br/>
              2. Scan when leaving office to <strong>Check-Out</strong>
            </div>
          </div>
          <script>
            window.onload = () => { window.print(); window.close(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-lg p-0 overflow-hidden border-slate-800 bg-[#0f172a] text-white shadow-2xl"
    >
      {/* Header */}
      <div className="p-6 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/30">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              Office Attendance QR
              <Badge variant="default" className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30 text-[10px]">
                Live
              </Badge>
            </h2>
            <p className="text-xs text-slate-400">Scan with smartphone camera to Check-In / Check-Out</p>
          </div>
        </div>

        <div className="flex items-center space-x-1 text-xs text-slate-400 font-mono">
          <Clock className="h-3.5 w-3.5 text-teal-400" />
          <span>{currentTime || "IST"}</span>
        </div>
      </div>

      {/* QR Display Card */}
      <div className="p-6 flex flex-col items-center justify-center space-y-4">
        <div className="relative rounded-3xl bg-white p-6 shadow-2xl border-4 border-teal-500/30 group">
          {isLoading ? (
            <div className="flex h-64 w-64 items-center justify-center">
              <RefreshCw className="h-8 w-8 animate-spin text-slate-800" />
            </div>
          ) : qrDataUrl ? (
            <img src={qrDataUrl} alt="Office Attendance QR" className="h-64 w-64 object-contain rounded-xl" />
          ) : (
            <div className="flex h-64 w-64 items-center justify-center text-slate-400 text-xs">
              Failed to load QR code
            </div>
          )}

          {/* Overlay center badge */}
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <span className="rounded-full bg-slate-900 px-3 py-1 text-[10px] font-bold text-teal-400 shadow-md">
              EVOLIX OFFICE
            </span>
          </div>
        </div>

        {/* How it works description */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 text-xs text-slate-300 w-full space-y-2">
          <div className="flex items-center space-x-2 text-teal-400 font-bold">
            <Smartphone className="h-4 w-4" />
            <span>Automatic Dual-Action Scanner</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
            <div className="rounded-lg bg-emerald-950/40 border border-emerald-800/40 p-2 text-emerald-300">
              <p className="font-bold">☀️ 1st Scan (Arrival)</p>
              <p className="text-[10px] text-emerald-400/80 mt-0.5">Records your check-in time automatically.</p>
            </div>
            <div className="rounded-lg bg-amber-950/40 border border-amber-800/40 p-2 text-amber-300">
              <p className="font-bold">🌙 2nd Scan (Departure)</p>
              <p className="text-[10px] text-amber-400/80 mt-0.5">Calculates hours and logs you out.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="p-6 bg-slate-950/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownload}
            disabled={isLoading || !qrDataUrl}
            className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white text-xs"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Save Image
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            disabled={isLoading || !qrDataUrl}
            className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white text-xs"
          >
            Print Poster
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopy}
            className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white text-xs"
          >
            {copied ? <Check className="mr-1.5 h-3.5 w-3.5 text-teal-400" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
            {copied ? "Copied Link" : "Copy Link"}
          </Button>
        </div>

        <Button
          size="sm"
          onClick={() => window.open("/attendance/kiosk", "_blank")}
          className="bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold text-xs"
        >
          <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
          Fullscreen Office Kiosk
        </Button>
      </div>
    </Modal>
  );
}
