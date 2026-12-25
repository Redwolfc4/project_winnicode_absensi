"use client";

import { useEffect, useRef } from "react";
import { ensureGSAP, gsap, useMotionEnabled } from "../../lib/gsap";
import type { Task } from "../../models";

export const WORKFLOW_STAGES = ["Pending", "Submitted", "Diterima", "Selesai"] as const;

type WorkflowStage = (typeof WORKFLOW_STAGES)[number];

const STAGE_TONE: Record<WorkflowStage, { iconBox: string; stepPill: string }> = {
  Pending: {
    iconBox: "bg-pink-50 text-[#fa1fa6] dark:bg-pink-950/50 dark:text-pink-300",
    stepPill: "text-[#fa1fa6] dark:text-pink-300",
  },
  Submitted: {
    iconBox: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300",
    stepPill: "text-amber-600 dark:text-amber-300",
  },
  Diterima: {
    iconBox: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300",
    stepPill: "text-emerald-600 dark:text-emerald-300",
  },
  Selesai: {
    iconBox: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300",
    stepPill: "text-sky-600 dark:text-sky-300",
  },
};

function StageIcon({ stage }: { stage: WorkflowStage }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5" aria-hidden="true">
      {stage === "Pending" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {stage === "Submitted" && (
        <>
          <path d="M22 2 11 13" />
          <path d="m22 2-7 20-4-9-9-4Z" />
        </>
      )}
      {stage === "Diterima" && (
        <>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
      {stage === "Selesai" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </>
      )}
    </svg>
  );
}

export function getWorkflowStep(status: string, backendStep?: number): number {
  if (backendStep && backendStep >= 1 && backendStep <= WORKFLOW_STAGES.length) {
    return backendStep;
  }
  const idx = WORKFLOW_STAGES.indexOf(status as (typeof WORKFLOW_STAGES)[number]);
  return idx >= 0 ? idx + 1 : 1;
}

interface TaskWorkflowBarProps {
  status: string;
  step?: number;
  totalSteps?: number;
  variant?: "compact" | "full";
  onAdvance?: () => void;
  advancing?: boolean;
}

/**
 * Visualisasi workflow tugas (Pending → Submitted → Diterima → Selesai)
 * dengan animasi GSAP progres bar dan lencana `+1` saat tahap bertambah.
 */
export function TaskWorkflowBar({
  status,
  step,
  totalSteps = WORKFLOW_STAGES.length,
  variant = "compact",
  onAdvance,
  advancing,
}: TaskWorkflowBarProps) {
  const currentStep = getWorkflowStep(status, step);
  const prevStepRef = useRef(currentStep);
  const barRef = useRef<HTMLDivElement>(null);
  const plusOneRef = useRef<HTMLSpanElement>(null);
  const motionEnabled = useMotionEnabled();

  useEffect(() => {
    const prev = prevStepRef.current;
    prevStepRef.current = currentStep;
    const pct = Math.min(100, Math.max(0, (currentStep / totalSteps) * 100));

    if (!motionEnabled) {
      if (barRef.current) barRef.current.style.width = `${pct}%`;
      return;
    }

    ensureGSAP();
    if (barRef.current) {
      gsap.to(barRef.current, {
        width: `${pct}%`,
        duration: 0.42,
        ease: "power2.out",
      });
    }
    if (currentStep > prev && plusOneRef.current) {
      gsap.fromTo(
        plusOneRef.current,
        { y: 6, opacity: 0, scale: 0.7 },
        {
          y: -10,
          opacity: 1,
          scale: 1.08,
          duration: 0.35,
          ease: "back.out(2)",
          onComplete: () => {
            if (plusOneRef.current) {
              gsap.to(plusOneRef.current, { opacity: 0, y: -16, duration: 0.35, delay: 0.25 });
            }
          },
        },
      );
    }
  }, [currentStep, totalSteps, motionEnabled]);

  const badgeClass =
    status === "Submitted"
      ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
      : status === "Diterima"
        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
        : status === "Selesai"
          ? "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          : "bg-pink-100 text-[#fa1fa6] dark:bg-pink-950/60 dark:text-pink-300";

  if (variant === "full") {
    return (
      <div className="relative rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>
            {status} ({currentStep}/{totalSteps})
          </span>
          <div className="relative flex items-center gap-2">
            <span
              ref={plusOneRef}
              aria-hidden="true"
              className="pointer-events-none absolute -top-3 right-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 shadow"
            >
              +1
            </span>
            {onAdvance && currentStep < totalSteps && (
              <button
                type="button"
                disabled={advancing}
                onClick={onAdvance}
                className="rounded-lg bg-[#ff66c4] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#fa1fa6] disabled:opacity-50"
              >
                {advancing ? "..." : "+1 Stage"}
              </button>
            )}
          </div>
        </div>

        <div className="relative mb-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            ref={barRef}
            style={{ width: `${(currentStep / totalSteps) * 100}%` }}
            className="h-full rounded-full bg-gradient-to-r from-[#ff66c4] to-emerald-500"
          />
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center">
          {WORKFLOW_STAGES.map((stage, idx) => {
            const reached = idx + 1 <= currentStep;
            const active = idx + 1 === currentStep;
            return (
              <div key={stage} className="flex flex-col items-center gap-1">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold transition ${
                    active
                      ? "bg-[#ff66c4] text-white ring-2 ring-pink-200 dark:ring-pink-900"
                      : reached
                        ? "bg-emerald-500 text-white"
                        : "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {idx + 1}
                </span>
                <span
                  className={`text-[10px] ${
                    active ? "font-bold text-[#fa1fa6]" : reached ? "font-medium text-slate-700 dark:text-slate-300" : "text-slate-400"
                  }`}
                >
                  {stage}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="relative inline-flex min-w-[148px] flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
          {status}
        </span>
        <span className="text-[10px] font-mono text-slate-400">
          {currentStep}/{totalSteps}
        </span>
        {onAdvance && currentStep < totalSteps && (
          <button
            type="button"
            disabled={advancing}
            onClick={onAdvance}
            title="Advance +1 step"
            className="ml-auto rounded-md border border-pink-200 bg-pink-50 px-1.5 py-0.5 text-[10px] font-bold text-[#fa1fa6] transition hover:bg-[#ff66c4] hover:text-white disabled:opacity-40 dark:border-pink-900/60 dark:bg-pink-950/40"
          >
            {advancing ? "…" : "+1"}
          </button>
        )}
      </div>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          ref={barRef}
          style={{ width: `${(currentStep / totalSteps) * 100}%` }}
          className="h-full rounded-full bg-gradient-to-r from-[#ff66c4] to-emerald-500"
        />
      </div>
      <span
        ref={plusOneRef}
        aria-hidden="true"
        className="pointer-events-none absolute -top-2 right-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 shadow"
      >
        +1
      </span>
    </div>
  );
}

/** Ringkasan jumlah tugas per tahap workflow dengan animasi GSAP ringan. */
export function TaskWorkflowSummary({ items }: { items: Task[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const motionEnabled = useMotionEnabled();

  const counts = WORKFLOW_STAGES.map((stage) => ({
    stage,
    count: items.filter((t) => t.status === stage).length,
  }));

  useEffect(() => {
    const scope = wrapRef.current;
    if (!motionEnabled || !scope) return;
    ensureGSAP();
    const ctx = gsap.context(() => {
      gsap.from(scope.querySelectorAll('[data-wf-pill]'), {
        y: 8,
        opacity: 0.4,
        duration: 0.35,
        stagger: 0.05,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }, scope);
    return () => ctx.revert();
  }, [motionEnabled]);

  return (
    <div
      ref={wrapRef}
      className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
      aria-label="Workflow stages summary"
    >
      {counts.map((c, idx) => {
        const tone = STAGE_TONE[c.stage];
        return (
          <div
            key={c.stage}
            data-wf-pill=""
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          >
            <div className="flex items-center gap-2.5">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.iconBox}`}>
                <StageIcon stage={c.stage} />
              </span>
              <div className="flex flex-col leading-tight">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${tone.stepPill}`}>
                  #{idx + 1}
                </span>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{c.stage}</span>
              </div>
            </div>
            <span className="text-base font-bold text-slate-900 dark:text-slate-100">{c.count}</span>
          </div>
        );
      })}
    </div>
  );
}

