"use client";

import type { StatKind } from "../../types/components/dashboard/StatCard";

export type { StatKind } from "../../types/components/dashboard/StatCard";

const STAT_TONES: Record<StatKind, { valueColor: string; iconBg: string }> = {
  participants: {
    valueColor: "text-slate-900 dark:text-slate-100",
    iconBg: "bg-pink-50 text-[#fa1fa6] dark:bg-pink-950/50 dark:text-pink-300",
  },
  present: {
    valueColor: "text-emerald-600",
    iconBg: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  late: {
    valueColor: "text-amber-600",
    iconBg: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300",
  },
  absent: {
    valueColor: "text-rose-600",
    iconBg: "bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300",
  },
  leave: {
    valueColor: "text-sky-600",
    iconBg: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300",
  },
};

function StatIcon({ kind }: { kind: StatKind }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      {kind === "participants" && (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      )}
      {kind === "present" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
      {kind === "late" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {kind === "absent" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m15 9-6 6" />
          <path d="m9 9 6 6" />
        </>
      )}
      {kind === "leave" && (
        <>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4" />
          <path d="M8 2v4" />
          <path d="M3 10h18" />
        </>
      )}
    </svg>
  );
}

/** Kartu metrik dashboard dengan ikon terstandar untuk setiap status kehadiran/peserta. */
export default function StatCard({
  kind,
  label,
  value,
  gsapItem = false,
}: {
  kind: StatKind;
  label: string;
  value: number | string;
  gsapItem?: boolean;
}) {
  const tone = STAT_TONES[kind];
  return (
    <div
      {...(gsapItem ? { "data-gsap-item": "" } : {})}
      className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
    >
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <p className={`mt-1 text-3xl font-bold ${tone.valueColor}`}>{value}</p>
      </div>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.iconBg}`}>
        <StatIcon kind={kind} />
      </span>
    </div>
  );
}

