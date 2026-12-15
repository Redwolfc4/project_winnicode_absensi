"use client";

import { useEffect, useRef } from "react";
import { useDismissOnOutside } from "../useDismissOnOutside";
import type { BaseModalProps } from "../../types/components/ui/BaseModal";

export type { BaseModalProps } from "../../types/components/ui/BaseModal";

function CloseGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

/**
 * Dialog generik berbentuk panel mengambang: header, body, dan footer opsional.
 * Menangani Escape, klik di luar, dan fokus kembali ke pembuka.
 * Render hanya saat `open` true.
 */
export default function BaseModal({
  open,
  onClose,
  triggerRef,
  id,
  title,
  header,
  children,
  footer,
  closeLabel = "Close",
  style,
  className = "",
  closeOnOutside = true,
  closeOnEscape = true,
  returnFocus = true,
  overlay = false,
  actions,
}: BaseModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fallbackTriggerRef = useRef<HTMLElement>(null);
  const trigger = triggerRef ?? fallbackTriggerRef;

  // Mode overlay menutup lewat klik latar (lihat di bawah), bukan lewat listener dokumen.
  useDismissOnOutside(open && closeOnOutside && !overlay, panelRef, trigger, onClose);

  useEffect(() => {
    if (!open || !closeOnEscape) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
      if (returnFocus) trigger.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeOnEscape, onClose, returnFocus, trigger]);

  if (!open) return null;

  const titleId = `${id}-title`;
  const defaultHeader = title ? (
    <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#ff66c4] to-[#fa1fa6] px-4 py-3 text-white">
      <h2 id={titleId} className="text-sm font-bold">
        {title}
      </h2>
      <button
        type="button"
        onClick={() => {
          onClose();
          if (returnFocus) trigger.current?.focus();
        }}
        aria-label={closeLabel}
        className="rounded-lg p-1.5 transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
      >
        <CloseGlyph />
      </button>
    </div>
  ) : null;

  const actionButtons = actions?.length ? (
    <div className="flex flex-wrap justify-end gap-2">
      {actions.map((a) => (
        <button
          key={a.label}
          type={a.form ? "submit" : "button"}
          form={a.form}
          onClick={a.onClick}
          disabled={a.disabled || a.loading}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] disabled:opacity-50 ${
            a.variant === "danger"
              ? "bg-rose-600 text-white hover:bg-rose-700"
              : a.variant === "secondary"
                ? "border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                : "bg-[#ff66c4] text-white hover:bg-[#fa1fa6]"
          }`}
        >
          {a.label}
        </button>
      ))}
    </div>
  ) : null;
  const footerContent = footer ?? actionButtons;

  const panel = (
    <div
      id={id}
      ref={panelRef}
      role="dialog"
      aria-modal={overlay ? "true" : "false"}
      aria-labelledby={title ? titleId : undefined}
      style={style}
      className={`${overlay ? "relative w-full max-w-lg" : "fixed"} z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {header ?? defaultHeader}
      <div className={overlay ? "max-h-[70vh] overflow-y-auto p-4" : "p-4"}>{children}</div>
      {footerContent && <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">{footerContent}</div>}
    </div>
  );

  if (!overlay) return panel;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (closeOnOutside && e.target === e.currentTarget) onClose();
      }}
    >
      {panel}
    </div>
  );
}
