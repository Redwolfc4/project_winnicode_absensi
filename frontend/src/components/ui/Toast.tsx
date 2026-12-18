"use client";

import { useEffect, useRef, useState } from "react";
import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { ToastItem, ToastVariant } from "../../types/components/ui/toast";

const STYLES: Record<ToastVariant, { box: string; icon: string; bar: string }> = {
  success: {
    box: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100",
    icon: "text-emerald-600 dark:text-emerald-400",
    bar: "bg-emerald-500",
  },
  error: {
    box: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100",
    icon: "text-rose-600 dark:text-rose-400",
    bar: "bg-rose-500",
  },
  warning: {
    box: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
    icon: "text-amber-600 dark:text-amber-400",
    bar: "bg-amber-500",
  },
  info: {
    box: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100",
    icon: "text-sky-600 dark:text-sky-400",
    bar: "bg-sky-500",
  },
};

const ICONS: Record<ToastVariant, React.ReactNode> = {
  success: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 10v4M12 17.5v.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.01" />
    </>
  ),
};

/**
 * Satu toast: animasi masuk/keluar, hilang otomatis (jeda saat kursor di atasnya atau fokus),
 * tombol tutup, dan bilah sisa waktu. Error memakai role="alert" agar langsung dibacakan screen reader.
 */
export default function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const closeLabel = getDictionary(useLanguage()).common.close;
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(item.duration);
  const startedAt = useRef(0);
  const style = STYLES[item.variant];

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Timer dengan jeda: sisa waktu disimpan saat dijeda, dilanjutkan saat dilepas.
  useEffect(() => {
    if (paused) return;
    startedAt.current = performance.now();
    const timer = setTimeout(() => onDismiss(item.id), remaining);
    return () => {
      clearTimeout(timer);
      setRemaining((r) => Math.max(0, r - (performance.now() - startedAt.current)));
    };
  }, [paused, item.id, onDismiss]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      role={item.variant === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto relative w-full overflow-hidden rounded-xl border shadow-lg transition duration-200 ease-out ${style.box} ${
        shown ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"
      }`}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`mt-0.5 h-5 w-5 shrink-0 ${style.icon}`} aria-hidden="true">
          {ICONS[item.variant]}
        </svg>
        <p className="min-w-0 flex-1 break-words text-sm font-medium">{item.message}</p>
        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label={closeLabel}
          className="rounded-md p-0.5 opacity-60 transition hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div
        className={`absolute bottom-0 left-0 h-0.5 ${style.bar} origin-left`}
        style={{
          width: "100%",
          // Berjalan: menyusut ke 0 selama sisa waktu. Dijeda: berhenti di sisa waktu saat ini.
          transform: `scaleX(${paused || !shown ? Math.max(0, remaining) / item.duration : 0})`,
          transition: paused || !shown ? "none" : `transform ${remaining}ms linear`,
        }}
      />
    </div>
  );
}
