"use client";

import * as React from "react";
import { Camera, RefreshCw, CheckCircle2, AlertTriangle, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

interface CameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (data: any) => void;
}

export function CameraScannerModal({
  isOpen,
  onClose,
  onScanSuccess,
}: CameraScannerModalProps) {
  const [scannerError, setScannerError] = React.useState<string | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [html5QrCodeInstance, setHtml5QrCodeInstance] = React.useState<any>(null);
  const scannerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let scanner: any = null;

    if (isOpen) {
      setScannerError(null);
      setIsProcessing(false);

      // Dynamically load and start Html5QrcodeScanner
      const startScanner = async () => {
        try {
          const { Html5Qrcode } = await import("html5-qrcode");
          const elementId = "qr-reader-viewport";
          const qrCodeScanner = new Html5Qrcode(elementId);
          scanner = qrCodeScanner;
          setHtml5QrCodeInstance(qrCodeScanner);

          await qrCodeScanner.start(
            { facingMode: "environment" },
            {
              fps: 10,
              qrbox: { width: 250, height: 250 },
            },
            async (decodedText: string) => {
              if (isProcessing) return;
              setIsProcessing(true);

              try {
                // Parse scanned URL / token
                let token = "";
                try {
                  const parsedUrl = new URL(decodedText);
                  token = parsedUrl.searchParams.get("token") || "";
                } catch {
                  token = decodedText;
                }

                // Call the QR scan API
                const res = await fetch("/api/attendance/qr-scan", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ token, notes: "In-App Camera Scan" }),
                });

                const json = await res.json();
                if (!res.ok || !json.success) {
                  throw new Error(json.error?.message || "Check-in / Check-out failed.");
                }

                // Stop scanner
                try {
                  await qrCodeScanner.stop();
                } catch {}

                onScanSuccess(json.data);
                onClose();
              } catch (err: any) {
                setScannerError(err.message || "Failed to process QR code.");
                setIsProcessing(false);
              }
            },
            (errorMessage: string) => {
              // Frame scan error (normal when QR is not in view)
            }
          );
        } catch (err: any) {
          setScannerError(
            err.message || "Unable to access camera. Please check camera permissions or scan with your phone's default camera."
          );
        }
      };

      // Slight delay to ensure DOM element exists
      const timer = setTimeout(startScanner, 200);
      return () => {
        clearTimeout(timer);
        if (scanner) {
          try {
            scanner.stop().catch(() => {});
          } catch {}
        }
      };
    } else {
      if (html5QrCodeInstance) {
        try {
          html5QrCodeInstance.stop().catch(() => {});
        } catch {}
      }
    }
  }, [isOpen]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-md p-0 overflow-hidden border-slate-800 bg-[#0f172a] text-white shadow-2xl"
    >
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Camera className="h-5 w-5 text-teal-400" />
          <h3 className="text-sm font-bold text-white">Scan Office QR Code</h3>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-white p-1 rounded-lg">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-6 flex flex-col items-center">
        {/* Viewport for QR scanner */}
        <div className="relative w-full aspect-square max-w-[300px] rounded-2xl overflow-hidden bg-slate-950 border-2 border-teal-500/50 shadow-inner flex items-center justify-center">
          <div id="qr-reader-viewport" className="w-full h-full" />
          
          {isProcessing && (
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex flex-col items-center justify-center space-y-2 z-20">
              <RefreshCw className="h-8 w-8 animate-spin text-teal-400" />
              <p className="text-xs font-semibold text-white">Recording Attendance...</p>
            </div>
          )}
        </div>

        {scannerError ? (
          <div className="mt-4 p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-300 text-xs flex items-start space-x-2 w-full">
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>{scannerError}</span>
          </div>
        ) : (
          <p className="text-xs text-slate-400 text-center mt-4">
            Point your camera at the Evolix Office QR code to automatically Check-In or Check-Out.
          </p>
        )}
      </div>

      <div className="p-4 bg-slate-950 border-t border-slate-800 flex justify-end">
        <Button variant="outline" size="sm" onClick={onClose} className="border-slate-700 bg-slate-900 text-xs text-slate-300 hover:bg-slate-800">
          Close Scanner
        </Button>
      </div>
    </Modal>
  );
}
