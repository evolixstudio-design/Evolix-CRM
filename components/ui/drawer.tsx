"use client";

import * as React from "react";
import {useFormExit} from './use-form-exit';
import {useDialogFocus} from "./use-dialog-focus";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  side?: "right" | "left";
  className?: string;
}

export function Drawer({
  isOpen,
  onClose,
  title,
  description,
  children,
  side = "right",
  className,
}: DrawerProps) {
  const exit=useFormExit(isOpen,onClose);
  const dialog=useDialogFocus(isOpen,exit.requestClose);
  const titleId=React.useId(),descriptionId=React.useId();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-stone-950/40 backdrop-blur-sm">
      <div
        onChangeCapture={exit.track}
        data-surface="dialog"
        ref={dialog} role="dialog" aria-modal="true" aria-labelledby={title?titleId:undefined} aria-label={title?undefined:"Details"} aria-describedby={description?descriptionId:undefined} tabIndex={-1}
        className={cn(
          "fixed inset-y-0 flex max-w-full bg-white dark:bg-[#171412] shadow-2xl border-[#ede8df] dark:border-stone-800 transition-transform duration-300 ease-in-out",
          side === "right" ? "right-0 border-l" : "left-0 border-r",
          "w-screen max-w-md",
          className
        )}
      >
        <div className="flex h-full w-full flex-col">
          {(title || description) && (
            <div className="flex items-center justify-between p-6 pb-4 border-b border-[#ede8df] dark:border-stone-800 shrink-0">
              <div>
                {title && <h3 id={titleId} className="text-lg font-bold tracking-tight text-stone-900 dark:text-white">{title}</h3>}
                {description && <p id={descriptionId} className="text-xs text-stone-500 dark:text-stone-400 font-medium">{description}</p>}
              </div>
              <button
                onClick={exit.requestClose}
                type="button"
                className="w-11 h-11 rounded-full flex items-center justify-center text-stone-400 hover:bg-[#f5f2eb] dark:hover:bg-stone-800 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
                aria-label="Close Drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className={cn("flex-1 min-h-0 overflow-y-auto", (title || description) && "p-6 pt-4")}>
            {children}
          </div>
        </div>
      </div>
      {exit.dialog}
    </div>
  );
}
