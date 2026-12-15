"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { TableFilterBarProps } from "../../types/components/ui/table";
import SearchableSelect from "./SearchableSelect";

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/** Search + filter dropdown. Komponen ini hanya melaporkan perubahan; pengambilan data (debounce, fetch) ada di `useServerTable`. */
export default function TableFilterBar({ search, onSearchChange, filters = [], onFilterChange }: TableFilterBarProps) {
  const t = getDictionary(useLanguage()).table;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <label className="relative block w-full max-w-sm">
        <span className="sr-only">{t.searchLabel}</span>
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
          <SearchIcon />
        </span>
        <input
          type="search"
          value={search}
          maxLength={100}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t.searchPlaceholder}
          className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] dark:border-slate-700 dark:bg-slate-900"
        />
      </label>
      {filters.map((filter) => (
        <SearchableSelect key={filter.key} filter={filter} onChange={(value) => onFilterChange?.(filter.key, value)} />
      ))}
    </div>
  );
}
