import type { SelectHTMLAttributes } from "react";
import { fieldSelectClass } from "./FormField";

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
  selectSize?: "md" | "lg";
  compact?: boolean;
  wrapperClassName?: string;
}

/**
 * Komponen `<select>` standar formulir dengan chevron seragam, efek hover/focus ring,
 * serta `cursor-pointer` saat hover.
 */
export default function SelectField({
  hasError = false,
  selectSize = "md",
  compact = false,
  wrapperClassName = "",
  className = "",
  children,
  ...rest
}: SelectFieldProps) {
  return (
    <div className={`relative ${compact ? "inline-flex items-center" : "w-full"} ${wrapperClassName}`}>
      <select
        {...rest}
        aria-invalid={hasError || rest["aria-invalid"] ? true : undefined}
        className={fieldSelectClass(hasError, className, selectSize, compact)}
      >
        {children}
      </select>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-400 transition-colors ${
          compact ? "right-2.5 h-3.5 w-3.5" : "right-3.5 h-4 w-4"
        }`}
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

