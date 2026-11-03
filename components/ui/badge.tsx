import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:ring-offset-2 select-none",
  {
    variants: {
      variant: {
        default:
          "border-stone-200 bg-stone-100 text-stone-800 dark:bg-stone-800 dark:border-stone-700 dark:text-stone-200",
        secondary:
          "border-[#ede8df] bg-[#f5f2eb] text-stone-700 dark:bg-stone-800 dark:border-stone-700 dark:text-stone-300",
        orange:
          "border-orange-200 bg-[#fff7ed] text-[#c2410c] dark:bg-orange-950/40 dark:border-orange-900/60 dark:text-orange-300",
        peach:
          "border-[#ffedd5] bg-[#fff7ed] text-[#9a3412] dark:bg-orange-950/40 dark:border-orange-900/60 dark:text-orange-300",
        success:
          "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300",
        warning:
          "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-300",
        destructive:
          "border-rose-200 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-300",
        outline:
          "border-[#ede8df] bg-transparent text-stone-700 dark:border-stone-700 dark:text-stone-300",
        info:
          "border-sky-200 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:border-sky-900 dark:text-sky-300",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
