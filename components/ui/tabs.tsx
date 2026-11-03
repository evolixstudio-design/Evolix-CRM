"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface TabOption {
  id: string;
  label: string;
  badge?: string | number;
}

export interface TabsProps {
  tabs: TabOption[];
  activeTab: string;
  onChange: (tabId: string) => void;
  className?: string;
}

export function Tabs({ tabs, activeTab, onChange, className }: TabsProps) {
  return (
    <div
      className={cn(
        "inline-flex h-11 items-center justify-center rounded-2xl bg-[#f5f2eb] dark:bg-stone-800/80 p-1 border border-[#ede8df] dark:border-stone-700/80 text-stone-600 dark:text-stone-300 select-none",
        className
      )}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onChange(tab.id)}
            className={cn(
              "inline-flex items-center justify-center whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/40 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50",
              isActive
                ? "bg-white dark:bg-[#171412] text-stone-900 dark:text-white shadow-sm"
                : "text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-200/40"
            )}
          >
            {tab.label}
            {tab.badge !== undefined && (
              <span
                className={cn(
                  "ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold",
                  isActive
                    ? "bg-[#fff7ed] text-[#c2410c] dark:bg-orange-950/80 dark:text-orange-300"
                    : "bg-[#ede8df] text-stone-600 dark:bg-stone-700 dark:text-stone-300"
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
