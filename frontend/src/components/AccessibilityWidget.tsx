"use client";

import { useEffect, useRef, useState } from "react";
import { getDictionary, LANGUAGES } from "../languages";
import { useLanguage } from "../lib/useLanguage";
import { useAppStore } from "../store/useAppStore";
import { notifyMotionChange } from "../lib/motion";
import BaseModal from "./ui/BaseModal";
import { useFloatingDrag } from "./useFloatingDrag";
import type { Prefs, SizePref, ThemePref } from "../types/components/AccessibilityWidget";

export const A11Y_STORAGE_KEY = "absensiku-a11y";
const DEFAULT_PREFS: Prefs = { theme: "system", size: "normal", motion: false };

export function readPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(A11Y_STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Menerapkan preferensi ke <html>. Dipanggil juga oleh script pra-render di layout. */
export function applyPrefs(prefs: Prefs) {
  const root = document.documentElement;
  const dark =
    prefs.theme === "dark" ||
    (prefs.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  root.classList.toggle("a11y-large", prefs.size === "large");
  root.classList.toggle("a11y-xlarge", prefs.size === "xlarge");
  root.classList.toggle("a11y-no-motion", prefs.motion);
  notifyMotionChange();
}

/** Menerapkan dan menyimpan preferensi (dipakai widget landing dan pemilih tema di app). */
export function savePrefs(prefs: Prefs) {
  applyPrefs(prefs);
  try {
    window.localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // penyimpanan tidak tersedia: pengaturan tetap berlaku untuk sesi ini
  }
}

function AccessibilityIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6"
      aria-hidden="true"
    >
      <circle cx="12" cy="4.5" r="1.8" fill="currentColor" stroke="none" />
      <path d="M5.5 8.5h13" />
      <path d="M12 8.5v5" />
      <path d="m9 21 3-7.5 3 7.5" />
      <path d="m8.5 13.5 3.5-1.5 3.5 1.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export default function AccessibilityWidget() {
  const language = useLanguage();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const t = getDictionary(language).a11y;

  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drag = useFloatingDrag();

  // Muat preferensi tersimpan setelah mount (aman untuk hidrasi).
  useEffect(() => {
    applyPrefs(readPrefs());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readPrefs().theme === "system") applyPrefs(readPrefs());
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const update = (next: Partial<Prefs>) => {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    savePrefs(merged);
  };


  const chip = (active: boolean) =>
    `rounded-xl border px-3 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#ff66c4] ${
      active
        ? "border-[#ff66c4] bg-pink-100 text-[#fa1fa6] dark:bg-pink-950/60 dark:text-pink-300"
        : "border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
    }`;

  const sizes: { value: SizePref; label: string }[] = [
    { value: "normal", label: t.sizeNormal },
    { value: "large", label: t.sizeLarge },
    { value: "xlarge", label: t.sizeXLarge },
  ];
  const themes: { value: ThemePref; label: string }[] = [
    { value: "system", label: t.themeSystem },
    { value: "light", label: t.themeLight },
    { value: "dark", label: t.themeDark },
  ];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (drag.consumeClick()) return;
          if (!open) setPrefs(readPrefs());
          setOpen(!open);
        }}
        {...drag.pointerHandlers}
        style={drag.buttonStyle}
        aria-label={open ? t.close : t.open}
        aria-expanded={open}
        aria-controls="accessibility-panel"
        className={`fixed bottom-24 right-5 z-50 flex h-14 w-14 touch-none select-none cursor-grab active:cursor-grabbing items-center justify-center rounded-full bg-slate-900 text-white shadow-xl ring-2 ring-white transition hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-[#ff66c4] focus:ring-offset-2 dark:bg-white dark:text-slate-900 dark:ring-slate-900 dark:hover:bg-slate-200 dark:focus:ring-offset-slate-950`}
      >
        {open ? <CloseIcon /> : <AccessibilityIcon />}
      </button>

      <BaseModal
        id="accessibility-panel"
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        title={t.title}
        closeLabel={t.close}
        style={drag.panelStyleFor(320)}
        className="bottom-44 right-4 w-[calc(100vw-2rem)] max-w-xs"
        footer={
          <button
            type="button"
            onClick={() => update({ theme: "system", size: "normal", motion: false })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#ff66c4] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {t.reset}
          </button>
        }
      >
          <div className="space-y-5">
            <fieldset>
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.sizeLegend}
              </legend>
              <div className="grid grid-cols-3 gap-2" role="group">
                {sizes.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={prefs.size === s.value}
                    onClick={() => update({ size: s.value })}
                    className={chip(prefs.size === s.value)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="flex items-start justify-between gap-3">
              <div>
                <p id="a11y-motion-label" className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t.motionLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.motionDesc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.motion}
                aria-labelledby="a11y-motion-label"
                onClick={() => update({ motion: !prefs.motion })}
                className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition focus:outline-none focus:ring-2 focus:ring-[#ff66c4] ${
                  prefs.motion ? "bg-[#ff66c4]" : "bg-slate-300 dark:bg-slate-700"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                    prefs.motion ? "translate-x-5" : ""
                  }`}
                />
              </button>
            </div>

            <fieldset>
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.themeLegend}
              </legend>
              <div className="grid grid-cols-3 gap-2" role="group">
                {themes.map((th) => (
                  <button
                    key={th.value}
                    type="button"
                    aria-pressed={prefs.theme === th.value}
                    onClick={() => update({ theme: th.value })}
                    className={chip(prefs.theme === th.value)}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.languageLegend}
              </legend>
              <div className="grid grid-cols-3 gap-2" role="group">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    aria-pressed={language === lang.code}
                    onClick={() => setLanguage(lang.code)}
                    className={chip(language === lang.code)}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
      </BaseModal>
    </>
  );
}
