import { CountUpValue } from './count-up-value';
import * as React from "react";
import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

export interface BentoCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "hero" | "peach" | "charcoal" | "interactive";
  span?: 1 | 2 | 3 | 4;
}

export const BentoCard = React.forwardRef<HTMLDivElement, BentoCardProps>(
  ({ className, variant = "default", span = 1, children, ...props }, ref) => {
    const variantStyles = {
      default:
        "bg-white dark:bg-[#171412] border-[#ede8df] dark:border-stone-800 text-stone-900 dark:text-stone-100 shadow-bento hover:shadow-bento-hover",
      hero:
        "bg-gradient-to-br from-[#fff7ed] via-[#ffedd5] to-[#fed7aa] border-[#fed7aa] text-stone-900 shadow-bento hover:shadow-orange-glow/20 dark:from-[#2a1708] dark:via-[#1f1207] dark:to-[#170e06] dark:border-orange-950 dark:text-stone-100",
      peach:
        "bg-[#fff7ed]/80 dark:bg-orange-950/30 border-[#ffedd5] dark:border-orange-900/40 text-stone-900 dark:text-stone-100 shadow-bento",
      charcoal:
        "bg-[#1c1917] text-white border-stone-800 shadow-bento hover:shadow-stone-950/40 dark:bg-[#0c0a09]",
      interactive:
        "bg-white dark:bg-[#171412] border-[#ede8df] dark:border-stone-800 text-stone-900 dark:text-stone-100 shadow-bento hover:shadow-bento-hover hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer transition-transform duration-200",
    }[variant];

    const spanStyles = {
      1: "col-span-1",
      2: "col-span-1 md:col-span-2",
      3: "col-span-1 md:col-span-2 lg:col-span-3",
      4: "col-span-1 md:col-span-2 lg:col-span-4",
    }[span];

    return (
      <div
        ref={ref}
        data-surface={variant === "default" || variant === "interactive" ? "card" : "brand-card"}
        className={cn(
          "rounded-3xl border p-6 transition-all duration-300 relative overflow-hidden flex flex-col justify-between",
          variantStyles,
          spanStyles,
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
BentoCard.displayName = "BentoCard";

export interface BentoStatCardProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  value: string | number | null | undefined;
  subtitle?: string;
  icon?: LucideIcon;
  iconColor?: string;
  iconBg?: string;
  delta?: {
    value: string;
    isPositive?: boolean;
  };
  trendLabel?: string;
}

export const BentoStatCard = React.forwardRef<HTMLDivElement, BentoStatCardProps>(
  (
    {
      title,
      value,
      subtitle,
      icon: Icon,
      iconColor = "text-[#c2410c] dark:text-orange-400",
      iconBg = "bg-[#fff7ed] dark:bg-orange-950/50",
      delta,
      trendLabel,
      className,
      ...props
    },
    ref
  ) => {
    return (
      <BentoCard ref={ref} className={cn("gap-4", className)} {...props}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {title}
          </span>
          {Icon && (
            <div
              className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 hover:scale-105",
                iconBg
              )}
            >
              <Icon className={cn("w-5 h-5", iconColor)} />
            </div>
          )}
        </div>

        <div>
          <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
            {typeof value === "number" || value == null ? <CountUpValue value={value} /> : value}
          </div>
          {(subtitle || delta) && (
            <div className="mt-2 flex items-center space-x-2 text-xs">
              {delta && (
                <span
                  className={cn(
                    "inline-flex items-center px-2 py-0.5 rounded-full font-semibold text-[11px]",
                    delta.isPositive
                      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                  )}
                >
                  {delta.isPositive ? "+" : ""}{delta.value}
                </span>
              )}
              {trendLabel && (
                <span className="text-stone-500 dark:text-stone-400 text-[11px] font-medium">
                  {trendLabel}
                </span>
              )}
              {subtitle && !trendLabel && (
                <span className="text-stone-500 dark:text-stone-400 text-[11px]">
                  {subtitle}
                </span>
              )}
            </div>
          )}
        </div>
      </BentoCard>
    );
  }
);
BentoStatCard.displayName = "BentoStatCard";

