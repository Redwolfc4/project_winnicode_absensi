"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { PaginationProps } from "../../types/components/ui/table";

const DEFAULT_PER_PAGE_OPTIONS = [10, 25, 50, 100] as const;
const MAX_VISIBLE_PAGES = 7;

/** Daftar nomor halaman dengan elipsis (`null`) bila halaman banyak: 1 … 4 5 6 … 20. */
export function pageWindow(current: number, last: number): (number | null)[] {
  if (last <= MAX_VISIBLE_PAGES) return Array.from({ length: last }, (_, i) => i + 1);
  const pages = new Set([1, last, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= last - 2) [last - 1, last - 2, last - 3].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= last).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}

export default function Pagination({
  page,
  perPage,
  total,
  onPageChange,
  onPerPageChange,
  perPageOptions = DEFAULT_PER_PAGE_OPTIONS,
}: PaginationProps) {
  const dict = getDictionary(useLanguage());
  const t = dict.table;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  const btn =
    "min-w-9 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800";

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
      <div className="flex flex-wrap items-center gap-3">
        <p aria-live="polite">
          {t.showing.replace("{from}", String(from)).replace("{to}", String(to)).replace("{total}", String(total))}
        </p>
        <label className="flex items-center gap-2">
          <span className="sr-only">{t.entriesPerPage}</span>
          <select
            value={perPage}
            onChange={(e) => onPerPageChange(Number(e.target.value))}
            aria-label={t.entriesPerPage}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            {perPageOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn} disabled={page <= 1} onClick={() => onPageChange(1)} aria-label={t.first}>
          «
        </button>
        <button type="button" className={btn} disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label={t.prev}>
          ‹
        </button>
        {pageWindow(page, lastPage).map((p, i) =>
          p === null ? (
            <span key={`gap-${i}`} aria-hidden="true" className="px-1.5">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-label={t.page.replace("{page}", String(p))}
              aria-current={p === page ? "page" : undefined}
              className={`${btn} ${p === page ? "border-[#ff66c4] bg-pink-100 text-[#fa1fa6] dark:bg-pink-950/60" : ""}`}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" className={btn} disabled={page >= lastPage} onClick={() => onPageChange(page + 1)} aria-label={t.next}>
          ›
        </button>
        <button type="button" className={btn} disabled={page >= lastPage} onClick={() => onPageChange(lastPage)} aria-label={t.last}>
          »
        </button>
      </nav>
    </div>
  );
}
