import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
  label?: string;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, label, error, id, "aria-describedby": describedBy, "aria-invalid": invalid, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-semibold text-stone-700 dark:text-stone-300">
            {label}
          </label>
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : invalid}
          aria-describedby={[describedBy, error ? errorId : undefined].filter(Boolean).join(" ") || undefined}
          type={type}
          className={cn(
            "flex h-10 w-full rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] px-3.5 py-2 text-base sm:text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/30 focus-visible:border-[#c2410c] disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-200",
            error && "border-rose-500 focus-visible:ring-rose-500/30",
            className
          )}
          ref={ref}
          {...props}
        />
        {error && <p id={errorId} role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    );
  }
);
Input.displayName = "Input";

export { Input };
