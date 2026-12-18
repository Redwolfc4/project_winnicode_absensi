"use client";

import { useState } from "react";
import { getDictionary } from "../../languages";
import { fromIso, toIso } from "../../lib/dates";
import { useLanguage } from "../../lib/useLanguage";
import type { PeriodPickerProps } from "../../types/components/ui/form";

const LOCALES = { id: "id-ID", en: "en-US", zh: "zh-CN" } as const;

/**
 * Pemilih periode (satu kontrol, mulai–selesai). Klik pertama = mulai, klik kedua = selesai (klik tanggal
 * sebelum mulai memindahkan mulai). Kalender dibuka inline di bawah tombol agar tidak terpotong modal.
 */
export default function PeriodPicker({ start, end, onChange, name, id, invalid, describedBy }: PeriodPickerProps) {
  const language = useLanguage();
  const t = getDictionary(language).forms.range;
  const locale = LOCALES[language];
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const d = fromIso(start) ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const fmt = (iso: string) =>
    fromIso(iso)?.toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" }) ?? "";
  const summary = start ? `${fmt(start)} – ${end ? fmt(end) : "…"}` : t.placeholder;

  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7; // minggu mulai Senin
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: lead + days }, (_, i) => (i < lead ? null : new Date(view.getFullYear(), view.getMonth(), i - lead + 1)));
  // 2024-01-01 adalah Senin: nama hari singkat mengikuti bahasa.
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: "short" }),
  );

  const pick = (d: Date) => {
    const iso = toIso(d);
    if (!start || end) onChange(iso, "");
    else if (iso < start) onChange(iso, "");
    else {
      onChange(start, iso);
      setOpen(false);
    }
  };
  const shift = (n: number) => setView(new Date(view.getFullYear(), view.getMonth() + n, 1));

  return (
    <div onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        type="button"
        name={name}
        id={id}
        aria-describedby={describedBy}
        data-invalid={invalid}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-xl border border-slate-300 px-3 py-2 text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] data-[invalid=true]:border-rose-500 dark:border-slate-700"
      >
        <span className={start ? "" : "text-slate-400"}>{summary}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4 text-slate-500" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => shift(-1)} aria-label={t.prev} className="rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
              ‹
            </button>
            <p className="text-sm font-semibold" aria-live="polite">
              {view.toLocaleDateString(locale, { month: "long", year: "numeric" })}
            </p>
            <button type="button" onClick={() => shift(1)} aria-label={t.next} className="rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
            {weekdays.map((w) => (
              <span key={w} className="py-1 text-slate-500">
                {w}
              </span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} />;
              const iso = toIso(d);
              const isStart = iso === start;
              const isEnd = iso === end;
              const inside = !!start && !!end && iso > start && iso < end;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => pick(d)}
                  aria-pressed={isStart || isEnd}
                  aria-label={d.toLocaleDateString(locale, { dateStyle: "full" })}
                  className={`py-1.5 text-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] ${
                    isStart || isEnd
                      ? "rounded-lg bg-[#ff66c4] font-semibold text-white"
                      : inside
                        ? "bg-pink-100 text-[#fa1fa6] dark:bg-pink-950/50"
                        : "rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-xs">
            <button type="button" onClick={() => onChange("", "")} className="text-slate-500 hover:underline">
              {t.clear}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="font-semibold text-[#fa1fa6] hover:underline">
              {t.apply}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
