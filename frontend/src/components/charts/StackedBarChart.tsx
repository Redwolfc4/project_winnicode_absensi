"use client";

import { useEffect, useRef, useState } from "react";
import type { ChartPoint, ChartSeries } from "../../types/components/charts/StackedBarChart";

export type { ChartPoint, ChartSeries } from "../../types/components/charts/StackedBarChart";

const BASE_PLOT_W = 600;
const H = 228;
const Y_AXIS_W = 36;
const PAD = { top: 14, right: 14, bottom: 30, left: 6 };
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;
const MIN_LABEL_CLEARANCE = 48;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));

/** Grafik batang bertumpuk (SVG). Mendukung zoom tombol (+/-), trackpad pinch, dan sumbu-X adaptif anti-tabrakan. */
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
  const [zoom, setZoom] = useState<number>(1);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setZoom((prev) => clampZoom(prev * factor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const active = series.filter((s) => !hidden.has(s.key));
  const totalOf = (p: ChartPoint) => active.reduce((n, s) => n + (p.values[s.key] ?? 0), 0);
  const max = Math.max(1, ...points.map(totalOf));
  const plotH = H - PAD.top - PAD.bottom;

  const baseSlot = points.length ? BASE_PLOT_W / points.length : BASE_PLOT_W;
  const slot = Math.max(18, baseSlot * zoom);
  const barW = Math.min(34, Math.max(8, slot * 0.56));
  const innerPlotW = Math.max(BASE_PLOT_W, Math.ceil(points.length * slot) + PAD.left + PAD.right);
  const labelStep = Math.max(1, Math.ceil(MIN_LABEL_CLEARANCE / slot));

  const toggle = (key: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (points.length === 0) return <p className="py-10 text-center text-sm text-slate-500">{emptyText}</p>;

  const hovered = hover === null ? null : points[hover];
  const hoveredX = hover === null ? 0 : PAD.left + slot * (hover + 0.5);
  const ctrlBtn =
    "inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 transition hover:border-[#ff66c4] hover:text-[#fa1fa6] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";

  return (
    <div>
      <div className="mb-2 flex items-center justify-end gap-1.5">
        <span className="mr-auto text-[11px] text-slate-400 dark:text-slate-500">
          Pinch / +/- zoom ({Math.round(zoom * 100)}%)
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
          disabled={zoom <= MIN_ZOOM}
          aria-label="Zoom out chart"
          className={ctrlBtn}
        >
          -
        </button>
        <button
          type="button"
          onClick={() => setZoom(1)}
          disabled={zoom === 1}
          aria-label="Reset chart zoom"
          className="inline-flex h-7 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 transition hover:border-[#ff66c4] hover:text-[#fa1fa6] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
          disabled={zoom >= MAX_ZOOM}
          aria-label="Zoom in chart"
          className={ctrlBtn}
        >
          +
        </button>
      </div>

      <div className="relative flex">
        {/* Sumbu Y tetap di kiri saat grafik di-zoom horizontal */}
        <svg
          width={Y_AXIS_W}
          height={H}
          viewBox={`0 0 ${Y_AXIS_W} ${H}`}
          className="shrink-0 select-none"
          aria-hidden="true"
        >
          {[0, 0.5, 1].map((f) => {
            const y = PAD.top + plotH * (1 - f);
            return (
              <text key={f} x={Y_AXIS_W - 6} y={y + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
                {Math.round(max * f)}
              </text>
            );
          })}
        </svg>

        <div
          ref={scrollRef}
          className="relative min-w-0 flex-1 overflow-x-auto pb-1"
          onMouseLeave={() => setHover(null)}
        >
          <svg
            width={zoom === 1 && innerPlotW <= BASE_PLOT_W ? "100%" : innerPlotW}
            height={H}
            viewBox={`0 0 ${innerPlotW} ${H}`}
            preserveAspectRatio="none"
            className="block min-w-full"
            role="img"
            aria-label="chart"
          >
            {[0, 0.5, 1].map((f) => {
              const y = PAD.top + plotH * (1 - f);
              return (
                <line
                  key={f}
                  x1={PAD.left}
                  x2={innerPlotW - PAD.right}
                  y1={y}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-700"
                  strokeDasharray="3 3"
                />
              );
            })}

            {points.map((p, i) => {
              const x = PAD.left + slot * i + (slot - barW) / 2;
              const centerX = PAD.left + slot * (i + 0.5);
              let y = PAD.top + plotH;
              const isLast = i === points.length - 1;
              const distToLast = (points.length - 1 - i) * slot;
              const baseShow = (i % labelStep === 0 && (isLast || distToLast >= MIN_LABEL_CLEARANCE * 0.75)) || isLast;
              const showLabel = hover === null ? baseShow : hover === i || (baseShow && Math.abs(i - hover) * slot >= MIN_LABEL_CLEARANCE);

              return (
                <g
                  key={`${p.label}-${i}`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  tabIndex={0}
                  aria-label={`${p.label}: ${totalOf(p)}`}
                  className="outline-none"
                >
                  <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH + 18} fill="transparent" />
                  {active.map((s) => {
                    const v = p.values[s.key] ?? 0;
                    const h = (v / max) * plotH;
                    y -= h;
                    return h > 0 ? (
                      <rect
                        key={s.key}
                        x={x}
                        y={y}
                        width={barW}
                        height={h}
                        rx={Math.min(4, Math.max(2, barW * 0.16))}
                        fill={s.color}
                        opacity={hover === null || hover === i ? 1 : 0.45}
                        className="transition-all duration-200"
                      />
                    ) : null;
                  })}
                  {showLabel && (
                    <>
                      <line
                        x1={centerX}
                        x2={centerX}
                        y1={PAD.top + plotH}
                        y2={PAD.top + plotH + 4}
                        className="stroke-slate-300 dark:stroke-slate-600"
                      />
                      <text
                        x={centerX}
                        y={H - 10}
                        textAnchor={isLast ? "end" : i === 0 ? "start" : "middle"}
                        className={`text-[10px] ${
                          hover === i ? "fill-[#fa1fa6] font-semibold" : "fill-slate-500"
                        }`}
                      >
                        {p.label}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute top-1 z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
              style={{ left: `min(calc(100% - 140px), max(4px, ${hoveredX - 40}px))` }}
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
