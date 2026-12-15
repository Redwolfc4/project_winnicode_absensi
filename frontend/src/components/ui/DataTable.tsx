"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { DataTableProps, SortDirection } from "../../types/components/ui/table";

function SortIcon({ active, direction }: { active: boolean; direction?: SortDirection | null }) {
  return (
    <svg viewBox="0 0 12 16" className="h-3.5 w-3 shrink-0" aria-hidden="true">
      <path d="M6 1 10 6H2z" className={active && direction === "asc" ? "fill-[#fa1fa6]" : "fill-slate-400/60"} />
      <path d="M6 15 2 10h8z" className={active && direction === "desc" ? "fill-[#fa1fa6]" : "fill-slate-400/60"} />
    </svg>
  );
}

/**
 * Tabel generik. Sorting hanya melaporkan kolom yang diklik lewat `onSort`; pengurutan sebenarnya
 * dilakukan server (pemanggil menyimpan sortBy/sortDirection dan mengambil ulang data).
 */
export default function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  sortBy,
  sortDirection,
  onSort,
  emptyText,
  loadingText,
}: DataTableProps<T>) {
  const dict = getDictionary(useLanguage());

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <table className="w-full text-left text-sm" aria-busy={loading}>
        <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
          <tr>
            {columns.map((col) => {
              const active = sortBy === col.key;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={col.sortable ? (active ? (sortDirection === "desc" ? "descending" : "ascending") : "none") : undefined}
                  className={`px-4 py-3 font-semibold ${col.className ?? ""}`}
                >
                  {col.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.key)}
                      aria-label={dict.table.sortBy.replace("{column}", col.label)}
                      className="inline-flex items-center gap-1.5 uppercase hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] dark:hover:text-slate-200"
                    >
                      {col.label}
                      <SortIcon active={active} direction={sortDirection} />
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className={`divide-y divide-slate-100 transition-opacity dark:divide-slate-800 ${loading ? "opacity-60" : ""}`}>
          {data.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((col) => (
                <td key={col.key} className={`px-4 py-3 ${col.className ?? ""}`}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
          {data.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                {loading ? loadingText : emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
