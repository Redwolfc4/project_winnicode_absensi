"use client";

import { useState } from "react";
import type { ChartSeries } from "./StackedBarChart";

const R = 15.9155; // keliling 100 → persen langsung jadi panjang garis

/** Donut interaktif: hover pada segmen atau legenda menyorot dan menampilkan jumlahnya di tengah. */
export default function DonutChart({
  series,
  values,
  emptyText,
}: {
  series: ChartSeries[];
  values: Record<string, number>;
  emptyText: string;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const total = series.reduce((n, s) => n + (values[s.key] ?? 0), 0);
  if (total === 0) return <p className="py-10 text-center text-sm text-slate-500">{emptyText}</p>;

  // Offset awal tiap segmen = 25 (jam 12) dikurangi persen segmen sebelumnya.
  const segments = series.map((s, i) => {
    const pct = ((values[s.key] ?? 0) / total) * 100;
    const before = series.slice(0, i).reduce((n, p) => n + ((values[p.key] ?? 0) / total) * 100, 0);
    return { s, pct, offset: 25 - before };
  });
  const current = series.find((s) => s.key === focus);
  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <svg viewBox="0 0 42 42" className="h-40 w-40" role="img" aria-label="chart" onMouseLeave={() => setFocus(null)}>
        {segments.map(({ s, pct, offset }) =>
          pct > 0 ? (
            <circle
              key={s.key}
              cx="21"
              cy="21"
              r={R}
              fill="none"
              stroke={s.color}
              strokeWidth={focus === s.key ? 6 : 4.5}
              strokeDasharray={`${pct} ${100 - pct}`}
              strokeDashoffset={offset}
              opacity={focus && focus !== s.key ? 0.35 : 1}
              className="cursor-pointer transition-all duration-300"
              onMouseEnter={() => setFocus(s.key)}
            />
          ) : null,
        )}
        <text x="21" y="21.5" textAnchor="middle" className="fill-current text-[7px] font-bold">
          {current ? values[current.key] ?? 0 : total}
        </text>
        <text x="21" y="27" textAnchor="middle" className="fill-slate-500 text-[3px]">
          {current ? current.label : "Total"}
        </text>
      </svg>
      <ul className="space-y-1.5 text-sm">
        {series.map((s) => (
          <li key={s.key} onMouseEnter={() => setFocus(s.key)} onMouseLeave={() => setFocus(null)} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
            {s.label}: <strong>{values[s.key] ?? 0}</strong>
            <span className="text-xs text-slate-500">({Math.round(((values[s.key] ?? 0) / total) * 100)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
