"use client";

import { useMemo } from "react";
import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { DateRange, PresetKind } from "../../types/components/ui/DateRangePicker";

export type { DateRange } from "../../types/components/ui/DateRangePicker";

/** Hari ini (WIB) sebagai YYYY-MM-DD. */
export function todayWIB(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isoToUtcDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

function utcDateToIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const d = isoToUtcDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return utcDateToIso(d);
}

/** Rentang default: 30 hari terakhir termasuk hari ini (WIB). */
export function defaultLast30Range(): DateRange {
  const end = todayWIB();
  return { start: addDaysIso(end, -29), end };
}

function presetRange(kind: PresetKind): DateRange {
  const today = todayWIB();
  switch (kind) {
    case "today":
      return { start: today, end: today };
    case "thisWeek": {
      // Senin minggu ini (WIB) sampai hari ini.
      const dow = isoToUtcDate(today).getUTCDay(); // 0=Minggu..6=Sabtu
      const mondayOffset = (dow + 6) % 7;
      return { start: addDaysIso(today, -mondayOffset), end: today };
    }
    case "thisMonth":
      return { start: `${today.slice(0, 8)}01`, end: today };
    case "last30Days":
      return defaultLast30Range();
  }
}

const inputClass =
  "bg-transparent text-sm focus:outline-none [color-scheme:light] dark:[color-scheme:dark]";

/** Pemilih rentang tanggal menyatu (start–end) dengan preset cepat + reset ke 30 hari terakhir. */
export default function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const t = getDictionary(useLanguage()).dateRange;

  const presets: { kind: PresetKind; label: string }[] = [
    { kind: "today", label: t.today },
    { kind: "thisWeek", label: t.thisWeek },
    { kind: "thisMonth", label: t.thisMonth },
    { kind: "last30Days", label: t.last30Days },
  ];

  const activePreset = useMemo<PresetKind | null>(() => {
    for (const p of presets) {
      const r = presetRange(p.kind);
      if (r.start === value.start && r.end === value.end) return p.kind;
    }
    return null;
    // presets hanya label; nilainya deterministik dari tanggal hari ini (WIB)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.start, value.end, t]);

  const setStart = (start: string) => {
    if (!start) return;
    onChange({ start, end: start > value.end ? start : value.end });
  };
  const setEnd = (end: string) => {
    if (!end) return;
    onChange({ start: end < value.start ? end : value.start, end });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          {t.start}
          <input type="date" value={value.start} max={value.end} onChange={(e) => setStart(e.target.value)} className={inputClass} />
        </label>
        <span aria-hidden="true" className="text-slate-400">–</span>
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          {t.end}
          <input type="date" value={value.end} min={value.start} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t.presetGroup}>
        {presets.map((p) => (
          <button
            key={p.kind}
            type="button"
            onClick={() => onChange(presetRange(p.kind))}
            aria-pressed={activePreset === p.kind}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              activePreset === p.kind
                ? "border-[#ff66c4] bg-[#ff66c4] text-white"
                : "border-slate-300 text-slate-600 hover:border-pink-300 hover:text-[#fa1fa6] dark:border-slate-700 dark:text-slate-300"
            }`}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(defaultLast30Range())}
          className="rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:border-pink-300 hover:text-[#fa1fa6] dark:border-slate-700"
        >
          {t.reset}
        </button>
      </div>
    </div>
  );
}
