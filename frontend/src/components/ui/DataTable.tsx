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
 * Tinggi wadah diatur lewat props: `heightMode` ("fill" default / "normal"), `limit` untuk
 * menampilkan hanya N baris teratas, dan `containerClassName` untuk kustomisasi tambahan.
 */
export default function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  sortBy,
  sortDirection,
  onSort,
  limit,
  heightMode = "fill",
  containerClassName = "",
  selectable = false,
  selectedKeys,
  onToggleRow,
  onToggleAll,
  selectAllLabel,
  selectRowLabel,
  emptyText,
  loadingText,
}: DataTableProps<T>) {
  const dict = getDictionary(useLanguage());
  const visible = limit != null && limit > 0 ? data.slice(0, limit) : data;
  const heightClass =
    heightMode === "fill" ? "min-h-[max(28rem,calc(100dvh-16rem))] max-h-[calc(100dvh-8rem)]" : "";
  const pageKeys = visible.map((row) => rowKey(row));
  const selectedOnPage = pageKeys.filter((key) => selectedKeys?.has(key)).length;
  const allChecked = selectable && pageKeys.length > 0 && selectedOnPage === pageKeys.length;
  const someChecked = selectedOnPage > 0 && !allChecked;

  return (
    <div className={`${heightClass} overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${containerClassName}`}>
      <table className="w-full text-left text-sm" aria-busy={loading}>
        <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
          <tr>
            {selectable && (
              <th scope="col" className="sticky top-0 z-10 w-10 bg-slate-50 px-4 py-3 dark:bg-slate-800">
                <input
                  type="checkbox"
                  checked={allChecked}
                  ref={(el) => {
                    if (el) el.indeterminate = someChecked;
                  }}
                  onChange={(e) => onToggleAll?.(e.target.checked)}
                  aria-label={selectAllLabel}
                  className="h-4 w-4 accent-[#ff66c4]"
                />
              </th>
            )}
            {columns.map((col) => {
              const active = sortBy === col.key;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={col.sortable ? (active ? (sortDirection === "desc" ? "descending" : "ascending") : "none") : undefined}
                  className={`sticky top-0 z-10 bg-slate-50 px-4 py-3 font-semibold dark:bg-slate-800 ${col.className ?? ""}`}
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
          {visible.map((row) => {
            const key = rowKey(row);
            const isSelected = selectable && !!selectedKeys?.has(key);
            return (
              <tr key={key} className={isSelected ? "bg-pink-50/70 dark:bg-pink-950/20" : undefined}>
                {selectable && (
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => onToggleRow?.(key, e.target.checked)}
                      aria-label={selectRowLabel}
                      className="h-4 w-4 accent-[#ff66c4]"
                    />
                  </td>
                )}
                {columns.map((col) => (
                  <td key={col.key} className={`px-4 py-3 ${col.className ?? ""}`}>
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
          {visible.length === 0 && (
            <tr>
              <td colSpan={columns.length + (selectable ? 1 : 0)} className="px-4 py-8 text-center text-slate-500">
                {loading ? loadingText : emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
