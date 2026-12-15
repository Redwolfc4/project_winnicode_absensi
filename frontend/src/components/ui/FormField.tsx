import type { FormFieldProps } from "../../types/components/ui/FormField";

/** Shared text-input styling; switches to a red border/ring when the field has an error. */
export function fieldInputClass(hasError = false, extra = "", size: "md" | "lg" = "md"): string {
  const state = hasError
    ? "border-rose-500 ring-2 ring-rose-100 focus:ring-rose-200 dark:border-rose-500 dark:ring-rose-950/60 dark:focus:ring-rose-900/50"
    : "border-slate-300 focus:ring-[#ff66c4] dark:border-slate-700";
  const sizing = size === "lg" ? "px-4 py-3.5 text-base" : "px-3.5 py-2.5 text-sm";
  return `w-full rounded-xl border bg-transparent ${sizing} focus:outline-none focus:ring-2 ${state} ${extra}`;
}

/** Label + control + helper text. The helper note swaps to the error message (red) when `error` is set. */
export default function FormField({ label, htmlFor, hint, error, required, children }: FormFieldProps) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-semibold">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      {children}
      {(error || hint) && (
        <p
          id={`${htmlFor}-helper`}
          role={error ? "alert" : undefined}
          className={`mt-1.5 text-xs ${error ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400"}`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
