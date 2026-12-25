"use client";

import { useEffect, useRef } from "react";
import { getDictionary, type Language } from "../../languages";
import { useActivityTimelineQuery } from "../../lib/api";
import { ensureGSAP, gsap, useMotionEnabled } from "../../lib/gsap";
import { useLanguage } from "../../lib/useLanguage";
import type { ActivityEntityType } from "../../models";

const LOCALE_MAP: Record<Language, string> = {
  id: "id-ID",
  en: "en-US",
  zh: "zh-CN",
};

function formatTimelineDate(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(LOCALE_MAP[language] ?? "id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function actorInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function dotTone(action: string, isLatest: boolean): string {
  if (isLatest) {
    return "bg-[#ff66c4] text-white ring-4 ring-pink-100 dark:ring-pink-950/60";
  }
  switch (action) {
    case "created":
    case "checked_in":
      return "bg-emerald-500 text-white";
    case "status_changed":
    case "advanced":
    case "progress_submitted":
      return "bg-amber-500 text-white";
    case "auto_absent":
      return "bg-rose-500 text-white";
    default:
      return "bg-slate-400 text-white dark:bg-slate-600";
  }
}

/**
 * Journey timeline kronologis (orang + tanggal + perubahan status) per entitas tabel.
 */
export default function ActivityTimeline({
  entityType,
  entityId,
  enabled = true,
}: {
  entityType: ActivityEntityType;
  entityId: string;
  enabled?: boolean;
}) {
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.timeline;
  const query = useActivityTimelineQuery(entityType, entityId, enabled);
  const listRef = useRef<HTMLOListElement>(null);
  const motionEnabled = useMotionEnabled();

  const items = query.data ?? [];

  useEffect(() => {
    const scope = listRef.current;
    if (!motionEnabled || !scope || items.length === 0) return;
    ensureGSAP();
    const ctx = gsap.context(() => {
      gsap.from(scope.querySelectorAll("[data-timeline-node]"), {
        y: 8,
        opacity: 0,
        duration: 0.28,
        stagger: 0.04,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }, scope);
    return () => ctx.revert();
  }, [items.length, entityId, motionEnabled]);

  const resolveActionLabel = (action: string) =>
    (t.actions as Record<string, string>)[action] ?? action.replaceAll("_", " ");

  return (
    <section
      aria-label={t.title}
      className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-[#ff66c4]" aria-hidden="true" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {t.title}
          </h3>
        </div>
        {items.length > 0 && (
          <span className="rounded-full bg-pink-100 px-2 py-0.5 text-[11px] font-semibold text-[#fa1fa6] dark:bg-pink-950/60 dark:text-pink-300">
            {items.length}
          </span>
        )}
      </div>

      {query.isLoading ? (
        <p className="py-2 text-xs text-slate-500">{t.loading}</p>
      ) : items.length === 0 ? (
        <p className="py-2 text-xs text-slate-500">{t.empty}</p>
      ) : (
        <ol ref={listRef} className="relative ml-2 space-y-3 border-l border-slate-200 pl-4 dark:border-slate-700/80">
          {items.map((item, idx) => {
            const isLatest = idx === 0;
            const hasTransition = Boolean(item.fromStatus || item.toStatus);
            const actorLabel = item.actorName || item.actorEmail || item.actorRole || "Sistem";
            return (
              <li key={item.id} data-timeline-node="" className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[23px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-bold ${dotTone(
                    item.action,
                    isLatest,
                  )}`}
                >
                  {isLatest ? "•" : ""}
                </span>

                <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {resolveActionLabel(item.action)}
                    </span>
                    <time
                      dateTime={item.createdAt}
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                    >
                      {formatTimelineDate(item.createdAt, language)} WIB
                    </time>
                  </div>

                  {hasTransition && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {item.fromStatus && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {item.fromStatus}
                        </span>
                      )}
                      {item.fromStatus && item.toStatus && (
                        <span className="text-slate-400" aria-hidden="true">
                          →
                        </span>
                      )}
                      {item.toStatus && (
                        <span className="rounded-md bg-pink-50 px-2 py-0.5 font-semibold text-[#fa1fa6] dark:bg-pink-950/50 dark:text-pink-300">
                          {item.toStatus}
                        </span>
                      )}
                    </div>
                  )}

                  {item.note && (
                    <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-300">
                      {item.note}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                      {actorInitials(actorLabel)}
                    </span>
                    <span>
                      {t.by} <strong className="font-semibold text-slate-700 dark:text-slate-200">{actorLabel}</strong>
                    </span>
                    {item.actorRole && (
                      <span className="rounded-full border border-slate-200 px-1.5 py-0.2 text-[10px] dark:border-slate-700">
                        {item.actorRole}
                      </span>
                    )}
                    {item.actorEmail && item.actorEmail !== actorLabel && (
                      <span className="truncate text-[10px] text-slate-400">· {item.actorEmail}</span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

