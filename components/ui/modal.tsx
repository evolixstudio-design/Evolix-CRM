"use client";

import * as React from "react";
import {useFormExit} from './use-form-exit';
import {useDialogFocus} from "./use-dialog-focus";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  className,
}: ModalProps) {
  const exit=useFormExit(isOpen,onClose);
  const dialog=useDialogFocus(isOpen,exit.requestClose);
  const titleId=React.useId(),descriptionId=React.useId();

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) exit.requestClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        onChangeCapture={exit.track}
        ref={dialog}
        data-surface="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : "Details"}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "relative w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-[#171412] shadow-2xl transition-all border border-[#ede8df] dark:border-stone-800 my-auto",
          className
        )}
      >
        {/* Sticky Header with Title and Close Button */}
        <div className="flex items-center justify-between p-5 sm:p-6 border-b border-[#ede8df] dark:border-stone-800 shrink-0">
          <div>
            {title && <h3 id={titleId} className="text-lg font-bold tracking-tight text-stone-900 dark:text-white">{title}</h3>}
            {description && (
              <p id={descriptionId} className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 font-medium">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={exit.requestClose}
            className="w-11 h-11 rounded-full flex items-center justify-center text-stone-400 hover:bg-[#f5f2eb] dark:hover:bg-stone-800 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
            title="Close"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        {/* Scrollable Modal Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
      </div>
      {exit.dialog}
    </div>
  );
}
