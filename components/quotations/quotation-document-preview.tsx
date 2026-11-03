"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { QuotationItem } from "@/types/quotation";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Printer, ArrowLeft, X } from "lucide-react";
import { QUOTATION_TEMPLATES } from "@/lib/quotation-templates";

export interface QuotationDocumentPreviewProps {
  quotation: QuotationItem;
  onClose: () => void;
}

export function QuotationDocumentPreview({ quotation, onClose }: QuotationDocumentPreviewProps) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Parse metadata from quotation.notes if stored as JSON
  let meta: any = {};
  try {
    if (quotation.notes && quotation.notes.startsWith("{")) {
      meta = JSON.parse(quotation.notes);
    }
  } catch (e) {
    meta = {};
  }

  // Find matching template or fallback
  const matchingTemplate = QUOTATION_TEMPLATES.find(
    (t) => t.id === meta.templateId || t.packageName.toLowerCase() === (meta.packageName || "").toLowerCase()
  ) || QUOTATION_TEMPLATES[1]; // default 3D website

  const serviceTitle = meta.serviceTitle || matchingTemplate.title || "WEBSITE DEVELOPMENT QUOTATION";
  const packageName = meta.packageName || matchingTemplate.packageName || "Dynamic 3D Website";
  const estimatedTimeline = meta.estimatedTimeline || matchingTemplate.estimatedTimeline || "30 Working Days";
  const revisions = meta.revisions || matchingTemplate.revisions || "2 Rounds";
  const deliverablesSummary = meta.deliverablesSummary || matchingTemplate.deliverablesSummary || "Responsive Website, Admin Access & Source Files";
  const clientLocation = meta.clientLocation || "Indore, Madhya Pradesh";
  const preparedByName = meta.preparedByName || quotation.createdBy.name || "Saifuddin";
  const preparedByDesignation = meta.preparedByDesignation || "Business Consultant";
  const preparedByContact = meta.preparedByContact || quotation.phone || "+91 90817 32399";

  const milestones = meta.milestones && meta.milestones.length > 0 ? meta.milestones : matchingTemplate.milestones;
  const features = meta.features && meta.features.length > 0 ? meta.features : matchingTemplate.features;
  const suitableFor = meta.suitableFor || matchingTemplate.suitableFor;
  const importantNotes = meta.importantNotes || matchingTemplate.importantNotes;
  const termsList = meta.termsList && meta.termsList.length > 0 ? meta.termsList : matchingTemplate.terms;

  const handlePrint = () => {
    window.print();
  };

  const content = (
    <div
      id="quotation-print-portal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm overflow-y-auto flex flex-col items-center p-3 sm:p-6 print:p-0 print:bg-white print:static print:overflow-visible"
    >
      {/* Embedded Strict Print CSS */}
      <style jsx global>{`
        @media print {
          /* Hide everything in the DOM except the print portal */
          body > *:not(#quotation-print-portal),
          header,
          aside,
          nav,
          main,
          .no-print {
            display: none !important;
          }

          html,
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: auto !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          #quotation-print-portal {
            position: static !important;
            inset: auto !important;
            background: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            display: block !important;
          }

          .print-doc-container {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: none !important;
          }

          .page-1-sheet {
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            padding: 10mm 12mm !important;
            min-height: 270mm !important;
            box-sizing: border-box !important;
          }

          .page-2-sheet {
            page-break-after: avoid !important;
            break-after: avoid !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            padding: 10mm 12mm !important;
            min-height: 270mm !important;
            box-sizing: border-box !important;
          }

          @page {
            size: A4 portrait;
            margin: 0;
          }
        }
      `}</style>

      {/* Top Floating Control Bar (Hidden on Print) */}
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 mb-4 flex items-center justify-between shadow-xl sticky top-2 z-50 print:hidden no-print">
        <div className="flex items-center space-x-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-8 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Quotations
          </Button>
          <div className="hidden sm:block">
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              {quotation.quotationNumber}
            </span>
            <span className="text-xs text-slate-500 ml-1.5">
              ({quotation.companyName || quotation.contactName})
            </span>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="primary"
            size="sm"
            onClick={handlePrint}
            className="h-8 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md"
          >
            <Printer className="h-4 w-4 mr-1.5" />
            Print / Save PDF (2 Pages)
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-8 w-8 p-0 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Close Preview (ESC)"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* 2-PAGE DOCUMENT WRAPPER */}
      <div className="print-doc-container w-full max-w-4xl bg-white shadow-2xl rounded-xl print:rounded-none font-sans text-slate-900 overflow-hidden mb-12 print:mb-0">
        
        {/* ==================== PAGE 01 OF 02 ==================== */}
        <div className="page-1-sheet p-8 sm:p-12 border-b border-slate-200 print:border-none flex flex-col justify-between">
          <div>
            {/* Top Brand Header */}
            <div className="flex items-start justify-between border-b-2 border-amber-500 pb-3 mb-5">
              <div className="flex items-center space-x-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.png"
                  alt="Evolix Studio"
                  className="h-11 w-11 object-contain"
                />
                <div>
                  <h2 className="text-lg font-black tracking-tight text-slate-950 uppercase flex items-center gap-1.5 leading-none">
                    <span>EVOLIX</span>
                    <span className="text-amber-600">STUDIO</span>
                  </h2>
                  <p className="text-[10px] font-semibold text-slate-500 tracking-wide mt-1">
                    Evolving Businesses Digitally.
                  </p>
                </div>
              </div>

              <div className="text-right">
                <h3 className="text-xs font-black text-slate-900 tracking-wider uppercase">
                  BUSINESS QUOTATION
                </h3>
                <p className="text-[9px] font-bold text-slate-400 tracking-widest uppercase">
                  PAGE 01 OF 02
                </p>
              </div>
            </div>

            {/* Quotation Main Title */}
            <div className="mb-4">
              <h1 className="text-2xl sm:text-3xl font-black text-slate-950 uppercase tracking-tight">
                {serviceTitle}
              </h1>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                Prepared exclusively for <span className="font-bold text-slate-900">{quotation.companyName || quotation.contactName}</span>
              </p>
            </div>

            {/* Two-Column Metadata Box */}
            <div className="grid grid-cols-2 gap-4 bg-slate-50/80 rounded-xl p-3.5 border border-slate-200 mb-4 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between py-0.5 border-b border-slate-200/60">
                  <span className="font-semibold text-slate-500 text-[11px]">Quotation No.</span>
                  <span className="font-bold text-slate-900 text-[11px]">{quotation.quotationNumber}</span>
                </div>
                <div className="flex justify-between py-0.5 border-b border-slate-200/60">
                  <span className="font-semibold text-slate-500 text-[11px]">Date Issued</span>
                  <span className="font-bold text-slate-900 text-[11px]">{formatDate(quotation.createdAt)}</span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span className="font-semibold text-slate-500 text-[11px]">Valid Until</span>
                  <span className="font-bold text-slate-900 text-[11px]">{quotation.validUntil ? formatDate(quotation.validUntil) : "15 Days from Issue"}</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between py-0.5 border-b border-slate-200/60">
                  <span className="font-semibold text-slate-500 text-[11px]">Prepared By</span>
                  <span className="font-bold text-slate-900 text-[11px]">{preparedByName}</span>
                </div>
                <div className="flex justify-between py-0.5 border-b border-slate-200/60">
                  <span className="font-semibold text-slate-500 text-[11px]">Designation</span>
                  <span className="font-bold text-slate-900 text-[11px]">{preparedByDesignation}</span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span className="font-semibold text-slate-500 text-[11px]">Contact</span>
                  <span className="font-bold text-slate-900 text-[11px]">{preparedByContact}</span>
                </div>
              </div>
            </div>

            {/* Section 1: CLIENT & PROJECT INFORMATION */}
            <div className="mb-4 rounded-lg overflow-hidden border border-slate-200">
              <div className="bg-[#0f1d30] text-white px-3.5 py-1.5 text-[10px] font-bold tracking-wider uppercase">
                CLIENT & PROJECT INFORMATION
              </div>
              <div className="p-3 grid grid-cols-2 gap-3 text-xs bg-white">
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Client / Company</span>
                  <p className="font-bold text-slate-900 text-[11px]">{quotation.companyName || quotation.contactName}</p>
                </div>
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Contact Person</span>
                  <p className="font-bold text-slate-900 text-[11px]">{quotation.contactName}</p>
                </div>
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Location</span>
                  <p className="font-bold text-slate-900 text-[11px]">{clientLocation}</p>
                </div>
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Project</span>
                  <p className="font-bold text-slate-900 text-[11px]">{packageName}</p>
                </div>
              </div>
            </div>

            {/* Section 2: SCOPE OF WORK & COMMERCIALS */}
            <div className="mb-4 rounded-lg overflow-hidden border border-slate-200">
              <div className="bg-[#0f1d30] text-white px-3.5 py-1.5 text-[10px] font-bold tracking-wider uppercase">
                SCOPE OF WORK & COMMERCIALS
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[9px] uppercase">
                    <th className="p-2 w-8 text-center">#</th>
                    <th className="p-2 w-44">DELIVERABLE</th>
                    <th className="p-2">SCOPE</th>
                    <th className="p-2 w-24 text-right">AMOUNT (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {quotation.items.map((it, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="p-2 text-center font-bold text-slate-600 text-[10px]">{idx + 1}</td>
                      <td className="p-2 font-bold text-slate-900 text-[11px]">{it.description}</td>
                      <td className="p-2 text-slate-600 leading-tight text-[10px]">
                        {matchingTemplate.items[idx]?.scope || `High-quality delivery scope for ${it.description}`}
                      </td>
                      <td className="p-2 text-right font-medium text-slate-700 text-[11px]">
                        {it.unitRate > 0 ? `₹${it.unitRate.toLocaleString("en-IN")}` : "Included"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Commercials Summary Box */}
              <div className="flex justify-end p-2.5 bg-slate-50 border-t border-slate-200">
                <div className="w-56 space-y-0.5 text-xs">
                  <div className="flex justify-between text-slate-600 font-medium text-[10px]">
                    <span>Professional Fees</span>
                    <span>₹{quotation.subtotal.toLocaleString("en-IN")}</span>
                  </div>
                  {quotation.discountAmount > 0 && (
                    <div className="flex justify-between text-rose-600 font-medium text-[10px]">
                      <span>Discount</span>
                      <span>- ₹{quotation.discountAmount.toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-950 font-black text-xs pt-1 border-t-2 border-amber-500">
                    <span>TOTAL</span>
                    <span className="text-amber-700">₹{quotation.totalAmount.toLocaleString("en-IN")}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: PROJECT DELIVERY */}
            <div className="mb-4">
              <h4 className="text-[10px] font-black text-slate-900 uppercase tracking-wider mb-1.5">
                PROJECT DELIVERY
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 bg-slate-50 rounded-lg border border-slate-200 text-center">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Estimated Timeline
                  </span>
                  <p className="text-[11px] font-black text-slate-900">{estimatedTimeline}</p>
                </div>

                <div className="p-2 bg-slate-50 rounded-lg border border-slate-200 text-center">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Revisions Included
                  </span>
                  <p className="text-[11px] font-black text-slate-900">{revisions}</p>
                </div>

                <div className="p-2 bg-slate-50 rounded-lg border border-slate-200 text-center">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Deliverables
                  </span>
                  <p className="text-[10px] font-black text-slate-900 leading-tight">{deliverablesSummary}</p>
                </div>
              </div>
            </div>

            {/* Section 4: PAYMENT MILESTONES */}
            <div className="mb-4">
              <h4 className="text-[10px] font-black text-slate-900 uppercase tracking-wider mb-1.5">
                PAYMENT MILESTONES
              </h4>
              <div className="grid grid-cols-3 gap-2">
                {milestones.map((m: any, idx: number) => (
                  <div key={idx} className="p-2 bg-amber-50/40 rounded-lg border border-amber-200/80 text-center">
                    <span className="text-sm font-black text-amber-900 block">{m.percentage}%</span>
                    <span className="text-[9px] font-bold text-slate-700 block">{m.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Page 1 Footer */}
          <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-[9px] text-slate-500 font-medium">
            <div>
              <span className="font-bold text-slate-800">EVOLIX STUDIO</span> &bull; Web &bull; Software &bull; Marketing &bull; Branding
            </div>
            <div>
              evolix-studio.in &bull; @evolixstudio
            </div>
          </div>
        </div>

        {/* ==================== PAGE 02 OF 02 ==================== */}
        <div className="page-2-sheet p-8 sm:p-12 print:border-none flex flex-col justify-between">
          <div>
            {/* Top Brand Header */}
            <div className="flex items-start justify-between border-b-2 border-amber-500 pb-3 mb-5">
              <div className="flex items-center space-x-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.png"
                  alt="Evolix Studio"
                  className="h-11 w-11 object-contain"
                />
                <div>
                  <h2 className="text-lg font-black tracking-tight text-slate-950 uppercase flex items-center gap-1.5 leading-none">
                    <span>EVOLIX</span>
                    <span className="text-amber-600">STUDIO</span>
                  </h2>
                  <p className="text-[10px] font-semibold text-slate-500 tracking-wide mt-1">
                    Evolving Businesses Digitally.
                  </p>
                </div>
              </div>

              <div className="text-right">
                <h3 className="text-xs font-black text-slate-900 tracking-wider uppercase">
                  BUSINESS QUOTATION
                </h3>
                <p className="text-[9px] font-bold text-slate-400 tracking-widest uppercase">
                  PAGE 02 OF 02
                </p>
              </div>
            </div>

            {/* Included Features Section */}
            <div className="mb-4">
              <h3 className="text-xs font-black text-slate-950 uppercase tracking-wider mb-2 pb-1 border-b border-slate-200">
                INCLUDED FEATURES & SPECIFICATIONS
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] text-slate-700">
                {features.map((feat: string, idx: number) => (
                  <div key={idx} className="flex items-start space-x-1.5 leading-tight">
                    <span className="text-amber-600 font-bold mt-0.5">•</span>
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Suitable For & Important Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <h4 className="text-[9px] font-bold text-slate-900 uppercase tracking-wider mb-0.5">
                  Suitable For
                </h4>
                <p className="text-[9px] text-slate-600 leading-tight">{suitableFor}</p>
              </div>

              {importantNotes && (
                <div className="p-2.5 bg-amber-50/60 rounded-xl border border-amber-200">
                  <h4 className="text-[9px] font-bold text-amber-900 uppercase tracking-wider mb-0.5">
                    Important Note
                  </h4>
                  <p className="text-[9px] text-amber-900/80 leading-tight">{importantNotes}</p>
                </div>
              )}
            </div>

            {/* General Contract Terms */}
            <div className="mb-4">
              <h3 className="text-xs font-black text-slate-950 uppercase tracking-wider mb-2 pb-1 border-b border-slate-200">
                GENERAL TERMS & CONDITIONS
              </h3>
              <div className="space-y-1 text-[9px] text-slate-600 leading-tight">
                {termsList.map((term: string, idx: number) => (
                  <div key={idx} className="flex items-start space-x-1.5">
                    <span className="text-slate-400 font-bold">•</span>
                    <span>{term}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Computer Generated Quotation Notice */}
            <div className="mt-6 pt-3 border-t border-slate-200 text-center">
              <div className="inline-flex items-center justify-center px-4 py-1 rounded-full bg-slate-100 border border-slate-200">
                <p className="text-[9px] font-bold text-slate-700 uppercase tracking-wider">
                  This is a computer-generated quotation. No physical signature is required.
                </p>
              </div>
            </div>
          </div>

          {/* Page 2 Footer */}
          <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-[9px] text-slate-500 font-medium mt-4">
            <div>
              <span className="font-bold text-slate-800">EVOLIX STUDIO</span> &bull; Web &bull; Software &bull; Marketing &bull; Branding
            </div>
            <div>
              evolix-studio.in &bull; @evolixstudio
            </div>
          </div>
        </div>

      </div>
    </div>
  );

  if (!mounted) return null;
  return createPortal(content, document.body);
}
