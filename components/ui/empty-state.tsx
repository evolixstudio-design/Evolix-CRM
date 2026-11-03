import * as React from "react";
import { FolderOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#ede8df] dark:border-stone-800 p-8 sm:p-12 text-center bg-[#faf9f5]/60 dark:bg-stone-900/30",
        className
      )}
    >
      <div className="w-12 h-12 rounded-full bg-[#f4f1ea] dark:bg-stone-800 flex items-center justify-center text-stone-500 dark:text-stone-400 mb-3 shadow-inner">
        {icon || <FolderOpen className="h-6 w-6 text-stone-400" />}
      </div>
      <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">{title}</h3>
      {description && (
        <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400 max-w-sm">{description}</p>
      )}
      {actionLabel && onAction && (
        <Button variant="primary" size="sm" onClick={onAction} className="mt-4">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
