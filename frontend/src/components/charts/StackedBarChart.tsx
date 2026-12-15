"use client";

import { useState } from "react";

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}
export interface ChartPoint {
  label: string;
  values: Record<string, number>;
}

const W = 640;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 32 };

/** Grafik batang bertumpuk (SVG). Interaktif: hover menampilkan rincian, legenda menyembunyikan/menampilkan seri. */
export default function StackedBarChart({
  points,
  series,
  emptyText,
}: {
  points: ChartPoint[];
  series: ChartSeries[];
  emptyText: string;
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const active = series.filter((s) => !hidden.has(s.key));
  const totalOf = (p: ChartPoint) => active.reduce((n, s) => n + (p.values[s.key] ?? 0), 0);
  const max = Math.max(1, ...points.map(totalOf));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = points.length ? plotW / points.length : plotW;
  const barW = Math.min(36, slot * 0.64);
  const toggle = (key: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (points.length === 0) return <p className="py-10 text-center text-sm text-slate-500">{emptyText}</p>;

  const hovered = hover === null ? null : points[hover];
  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="chart" onMouseLeave={() => setHover(null)}>
          {[0, 0.5, 1].map((f) => {
            const y = PAD.top + plotH * (1 - f);
            return (
              <g key={f}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} className="stroke-slate-200 dark:stroke-slate-700" strokeDasharray="3 3" />
                <text x={PAD.left - 6} y={y + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
                  {Math.round(max * f)}
                </text>
              </g>
            );
          })}
          {points.map((p, i) => {
            const x = PAD.left + slot * i + (slot - barW) / 2;
            let y = PAD.top + plotH;
            return (
              <g key={p.label} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${p.label}: ${totalOf(p)}`}>
                <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill="transparent" />
                {active.map((s) => {
                  const v = p.values[s.key] ?? 0;
                  const h = (v / max) * plotH;
                  y -= h;
                  return h > 0 ? (
                    <rect key={s.key} x={x} y={y} width={barW} height={h} rx={2} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.45} className="transition-all duration-300" />
                  ) : null;
                })}
                <text x={x + barW / 2} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[9px]">
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
        {hovered && (
          <div
            className="pointer-events-none absolute top-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
            style={{ left: `${Math.min(70, Math.max(0, ((PAD.left + slot * (hover! + 0.5)) / W) * 100 - 8))}%` }}
          >
            <p className="mb-1 font-semibold">{hovered.label}</p>
            {series.map((s) => (
              <p key={s.key} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                {s.label}: <strong>{hovered.values[s.key] ?? 0}</strong>
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {series.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => toggle(s.key)}
            aria-pressed={!hidden.has(s.key)}
            className={`flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs transition dark:border-slate-700 ${hidden.has(s.key) ? "opacity-40" : ""}`}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
