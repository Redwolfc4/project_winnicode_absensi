import { cloneElement, isValidElement, type ReactElement } from "react";
import type { FormFieldProps } from "../../types/components/ui/FormField";
import FormHelper from "./FormHelper";

/** Shared text-input styling; switches to a red border/ring when the field has an error. */
export function fieldInputClass(hasError = false, extra = "", size: "md" | "lg" = "md"): string {
  const state = hasError
    ? "border-rose-500 ring-2 ring-rose-100 focus:ring-rose-200 dark:border-rose-500 dark:ring-rose-950/60 dark:focus:ring-rose-900/50"
    : "border-slate-300 hover:border-pink-400/70 focus:border-[#ff66c4] focus:ring-[#ff66c4] dark:border-slate-700 dark:hover:border-pink-500/60";
  const sizing = size === "lg" ? "px-4 py-3.5 text-base" : "px-3.5 py-2.5 text-sm";
  return `w-full rounded-xl border bg-transparent ${sizing} transition focus:outline-none focus:ring-2 ${state} ${extra}`;
}

/** Shared select styling matching FormField inputs with pointer cursor and right space for custom chevron. */
export function fieldSelectClass(
  hasError = false,
  extra = "",
  size: "md" | "lg" = "md",
  compact = false,
): string {
  const base = compact
    ? `rounded-lg border bg-white py-1.5 pl-2.5 pr-8 text-xs transition focus:outline-none focus:ring-2 dark:bg-slate-900 ${
        hasError
          ? "border-rose-500 ring-2 ring-rose-100 focus:ring-rose-200 dark:ring-rose-950/60"
          : "border-slate-300 hover:border-pink-400/70 focus:border-[#ff66c4] focus:ring-[#ff66c4] dark:border-slate-700 dark:hover:border-pink-500/60"
      }`
    : fieldInputClass(hasError, "bg-white pr-10 dark:bg-slate-900", size);
  return `appearance-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${base} ${extra}`;
}

/**
 * Label + control + helper text. Hint (note) selalu tampil bila ada dan tidak
 * hilang saat error; pesan error tampil sebagai varian invalid di bawahnya.
 * Untuk control DOM tunggal, `aria-describedby`/`aria-invalid` disuntikkan
 * otomatis dari helper yang ter-render.
 */
export default function FormField({ label, htmlFor, hint, error, required, children }: FormFieldProps) {
  const hintId = hint ? `${htmlFor}-helper` : undefined;
  const errorId = error ? `${htmlFor}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  let control = children;
  if (isValidElement(children) && typeof children.type === "string") {
    const child = children as ReactElement<Record<string, unknown>>;
    const existing = child.props["aria-describedby"] as string | undefined;
    const merged =
      [existing, describedBy].filter(Boolean).join(" ") || undefined;
    control = cloneElement(child, {
      "aria-describedby": merged,
      ...(error ? { "aria-invalid": true } : {}),
    } as Partial<Record<string, unknown>>);
  }

  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-semibold">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      {control}
      {hint && (
        <FormHelper id={hintId} variant="note">
          {hint}
        </FormHelper>
      )}
      {error && (
        <FormHelper id={errorId} variant="invalid">
          {error}
        </FormHelper>
      )}
    </div>
  );
}
