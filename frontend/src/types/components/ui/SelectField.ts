import type { SelectHTMLAttributes } from "react";

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
  selectSize?: "md" | "lg";
  compact?: boolean;
  wrapperClassName?: string;
}

