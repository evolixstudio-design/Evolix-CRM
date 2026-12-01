import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/40 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] select-none",
  {
    variants: {
      variant: {
        default:
          "bg-[#1c1917] text-white hover:bg-[#292524] dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white shadow-sm",
        primary:
          "bg-gradient-to-r from-[#c2410c] via-[#b43407] to-[#9a3412] hover:from-[#9a3412] hover:to-[#7c2d12] text-white font-semibold shadow-sm shadow-orange-950/20",
        peach:
          "bg-[#fff7ed] hover:bg-[#ffedd5] text-[#9a3412] font-semibold border border-[#fed7aa]/60 dark:bg-orange-950/40 dark:text-orange-200 dark:border-orange-900/50",
        destructive:
          "bg-rose-600 text-white hover:bg-rose-700 shadow-sm",
        outline:
          "border border-[#ede8df] dark:border-stone-700 bg-white dark:bg-[#171412] hover:bg-[#faf9f5] dark:hover:bg-stone-800 hover:border-orange-300 text-stone-700 dark:text-stone-200",
        secondary:
          "bg-[#f5f2eb] dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-[#ede8df] dark:hover:bg-stone-700",
        ghost:
          "hover:bg-[#ffedd5]/50 hover:text-[#9a3412] text-stone-600 dark:text-stone-300 dark:hover:bg-stone-800/60 dark:hover:text-stone-100",
        link:
          "text-orange-700 dark:text-orange-400 underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-4 py-2 min-h-[44px]",
        sm: "h-11 rounded-lg px-3 text-xs min-h-[44px]",
        lg: "h-11 rounded-xl px-7 text-base min-h-[44px]",
        icon: "h-11 w-11 min-h-[44px] min-w-[44px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
