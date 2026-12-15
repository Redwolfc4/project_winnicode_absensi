"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useDismissOnOutside } from "../useDismissOnOutside";

export type BaseModalProps = {
  open: boolean;
  onClose: () => void;
  /** Tombol pembuka. Klik di tombol ini tidak dihitung sebagai "klik di luar". */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Id untuk role="dialog"; wajib agar tombol pembuka bisa memakai aria-controls. */
  id: string;
  /** Header default: judul + tombol tutup. Kosongkan `title` jika memakai `header` sendiri. */
  title?: string;
  /** Header kustom; menggantikan header default. */
  header?: ReactNode;
  /** Area isi utama. */
  children: ReactNode;
  /** Area footer opsional (tombol aksi, catatan, dan sejenisnya). */
  footer?: ReactNode;
  /** Ikon/teks untuk tombol tutup di header default. */
  closeLabel?: string;
  /** Posisi dan ukuran panel (misalnya dari hook drag). */
  style?: CSSProperties;
  /** Class tambahan untuk kontainer panel. */
  className?: string;
  /** Tutup saat klik di luar panel (default true). */
  closeOnOutside?: boolean;
  /** Tutup saat tombol Escape (default true). */
  closeOnEscape?: boolean;
  /** Kembalikan fokus ke pembuka saat ditutup lewat Escape atau tombol tutup (default true). */
  returnFocus?: boolean;
};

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
}: BaseModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fallbackTriggerRef = useRef<HTMLElement>(null);
  const trigger = triggerRef ?? fallbackTriggerRef;

  useDismissOnOutside(open && closeOnOutside, panelRef, trigger, onClose);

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

  return (
    <div
      id={id}
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={title ? titleId : undefined}
      style={style}
      className={`fixed z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {header ?? defaultHeader}
      <div className="p-4">{children}</div>
      {footer && <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">{footer}</div>}
    </div>
  );
}
