"use client";

import { useRef } from "react";
import { getDictionary } from "../../languages";
import { useGsapReveal } from "../../lib/gsap";
import { useDashboardStats, type DashboardStatsParams } from "../../lib/useDashboardStats";
import { useLanguage } from "../../lib/useLanguage";
import DonutChart from "../charts/DonutChart";
import StackedBarChart, { type ChartSeries } from "../charts/StackedBarChart";

const COLORS = { hadir: "#10b981", telat: "#f59e0b", tidak_hadir: "#f43f5e", libur: "#0ea5e9" } as const;

/** KPI + grafik kehadiran admin. Data datang lewat WebSocket; `onChange` menyegarkan tabel saat data berubah. */
export default function AdminCharts({ params, onChange }: { params: DashboardStatsParams; onChange: () => void }) {
  const sectionRef = useRef<HTMLElement>(null);
  useGsapReveal(sectionRef);
  const t = getDictionary(useLanguage()).dashboard.charts;
  const { stats, live } = useDashboardStats(true, params, onChange);
  const fmtDay = (iso?: string) => (iso ? iso.split("-").reverse().join("/") : "");
  const latestLabel = params.end ? fmtDay(params.end) : t.today;
  const rangeLabel = params.start && params.end ? ` (${fmtDay(params.start)} – ${fmtDay(params.end)})` : "";

  const series: ChartSeries[] = (["hadir", "telat", "tidak_hadir", "libur"] as const).map((key) => ({
    key,
    label: t[key],
    color: COLORS[key],
  }));
  const points = (stats?.days ?? []).map((d) => ({
    // "15 december 2026" → "15 dec": cukup untuk sumbu X
    label: d.date.split(" ").slice(0, 2).map((p, i) => (i ? p.slice(0, 3) : p)).join(" "),
    values: { hadir: d.hadir, telat: d.telat, tidak_hadir: d.tidak_hadir, libur: d.libur },
  }));
  const card = "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";

  return (
    <section ref={sectionRef} aria-label={t.statsTitle} className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-lg">{t.statsTitle}</h2>
        <span
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            live ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-slate-800"
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-slate-400"}`} />
          {live ? t.live : t.reconnecting}
        </span>
      </div>

      <div data-gsap="stagger-group" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: t.staffTotal, value: stats?.staff_total ?? 0, color: "text-slate-900 dark:text-slate-100" },
          { label: `${t.hadir} · ${latestLabel}`, value: stats?.latest?.hadir ?? 0, color: "text-emerald-600" },
          { label: `${t.telat} · ${latestLabel}`, value: stats?.latest?.telat ?? 0, color: "text-amber-600" },
          { label: `${t.tidak_hadir} · ${latestLabel}`, value: stats?.latest?.tidak_hadir ?? 0, color: "text-rose-600" },
        ].map((k) => (
          <div key={k.label} data-gsap-item="" className={card}>
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className={`mt-1 text-3xl font-bold ${k.color}`}>{k.value}</p>
          </div>
        ))}
      </div>

      <div data-gsap="stagger-group" className="grid gap-4 lg:grid-cols-3">
        <div data-gsap-item="" className={`${card} lg:col-span-2`}>
          <h3 className="mb-3 text-sm font-semibold">{t.trendTitle}{rangeLabel}</h3>
          <StackedBarChart points={points} series={series} emptyText={t.noData} />
        </div>
        <div data-gsap-item="" className={card}>
          <h3 className="mb-3 text-sm font-semibold">{t.compositionTitle}</h3>
          <DonutChart series={series} values={stats?.totals ?? {}} emptyText={t.noData} />
        </div>
      </div>
    </section>
  );
}
