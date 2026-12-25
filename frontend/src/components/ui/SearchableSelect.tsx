"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { FilterConfig } from "../../types/components/ui/table";
import FilterIcon from "./FilterIcon";

/** Dropdown dengan kotak cari di dalamnya (menyaring daftar opsi); pilihan tetap diteruskan ke server lewat `onChange`. */
export default function SearchableSelect({
  filter,
  onChange,
}: {
  filter: FilterConfig;
  onChange: (value: string) => void;
}) {
  const t = getDictionary(useLanguage()).table;
  const [open, setOpen] = useState(false);
  const [needle, setNeedle] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const options = useMemo(() => [{ value: "", label: t.filterAll }, ...filter.options], [filter.options, t.filterAll]);
  const visible = options.filter((o) => o.label.toLowerCase().includes(needle.trim().toLowerCase()));
  const current = options.find((o) => o.value === filter.value)?.label ?? t.filterAll;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setNeedle("");
          setOpen(!open);
        }}
        className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm transition hover:border-pink-400/70 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] dark:border-slate-700 dark:bg-slate-900 dark:hover:border-pink-500/60 dark:hover:bg-slate-800"
      >
        <FilterIcon name={filter.icon} className="h-4 w-4 text-[#fa1fa6]" />
        <span className="text-slate-500">{filter.label}:</span>
        <span className="font-medium">{current}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <input
            autoFocus
            value={needle}
            onChange={(e) => setNeedle(e.target.value)}
            placeholder={t.filterSearchPlaceholder}
            aria-label={t.filterSearchPlaceholder}
            className="w-full border-b border-slate-200 bg-transparent px-3 py-2 text-sm focus:outline-none dark:border-slate-700"
          />
          <ul id={listId} role="listbox" className="max-h-56 overflow-y-auto py-1">
            {visible.map((o) => (
              <li key={o.value || "all"} role="option" aria-selected={o.value === filter.value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 ${
                    o.value === filter.value ? "font-semibold text-[#fa1fa6]" : ""
                  }`}
                >
                  {o.label}
                </button>
              </li>
            ))}
            {visible.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">{t.noOptions}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
