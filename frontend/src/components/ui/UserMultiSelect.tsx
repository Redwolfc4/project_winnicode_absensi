"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { getDictionary } from "../../languages";
import { fetchDashboard } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";

interface UserMultiSelectProps {
  selectedEmails: string[];
  placeholder: string;
  selectAllLabel: string;
  clearLabel: string;
  enabled?: boolean;
  onChange: (emails: string[]) => void;
}

/**
 * Multi-select dropdown user: hanya menampilkan Nama (`u.name`) di UI,
 * mendukung pilih 1, banyak, atau tombol Select All / Clear, dan
 * mengirimkan `email[]` sebagai value terpilih.
 */
export default function UserMultiSelect({
  selectedEmails,
  placeholder,
  selectAllLabel,
  clearLabel,
  enabled = true,
  onChange,
}: UserMultiSelectProps) {
  const dict = getDictionary(useLanguage());
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const usersQuery = useQuery({
    queryKey: ["users", "select-options"],
    queryFn: () => fetchDashboard("scope=all&per_page=100"),
    enabled,
  });

  const users = useMemo(() => usersQuery.data?.interns ?? [], [usersQuery.data]);
  const selectedSet = useMemo(() => new Set(selectedEmails), [selectedEmails]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.name.toLowerCase().includes(q));
  }, [users, search]);

  const allEmails = useMemo(() => users.map((u) => u.email), [users]);
  const allSelected = allEmails.length > 0 && allEmails.every((em) => selectedSet.has(em));

  const toggleOne = (email: string) => {
    const next = new Set(selectedSet);
    if (next.has(email)) next.delete(email);
    else next.add(email);
    onChange([...next]);
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      onChange([]);
    } else {
      onChange(allEmails);
    }
  };

  const selectedNames = users.filter((u) => selectedSet.has(u.email));
  const summaryText =
    selectedNames.length === 0
      ? placeholder
      : allSelected
        ? `${selectAllLabel} (${selectedNames.length})`
        : selectedNames.length <= 2
          ? selectedNames.map((u) => u.name).join(", ")
          : `${selectedNames.length} dipilih`;

  return (
    <div ref={rootRef} className="relative space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((prev) => !prev)}
          className="flex min-w-[220px] flex-1 items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900 transition hover:border-[#ff66c4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <span className={selectedNames.length === 0 ? "text-slate-400" : "font-medium"}>
            {summaryText}
          </span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <button
          type="button"
          onClick={toggleSelectAll}
          disabled={allEmails.length === 0}
          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
            allSelected
              ? "border-[#ff66c4] bg-pink-50 text-[#fa1fa6] dark:bg-pink-950/40"
              : "border-slate-300 bg-white text-slate-700 hover:border-[#ff66c4] hover:text-[#fa1fa6] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          }`}
        >
          {allSelected ? clearLabel : selectAllLabel}
        </button>
      </div>

      {selectedNames.length > 0 && !allSelected && (
        <div className="flex flex-wrap gap-1.5">
          {selectedNames.map((u) => (
            <span
              key={u.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-pink-50 px-2.5 py-1 text-xs font-medium text-[#fa1fa6] dark:bg-pink-950/40 dark:text-pink-300"
            >
              <span>{u.name}</span>
              <button
                type="button"
                onClick={() => toggleOne(u.email)}
                aria-label={`${dict.common.close} ${u.name}`}
                className="rounded-full px-0.5 hover:bg-pink-200/60 dark:hover:bg-pink-900/60"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {open && (
        <div className="absolute left-0 z-30 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.table.filterSearchPlaceholder}
              aria-label={dict.table.filterSearchPlaceholder}
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
          <ul id={listId} role="listbox" aria-multiselectable="true" className="max-h-56 overflow-y-auto py-1">
            {visible.map((u) => {
              const checked = selectedSet.has(u.email);
              return (
                <li key={u.id} role="option" aria-selected={checked}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm transition hover:bg-slate-100 dark:hover:bg-slate-800">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOne(u.email)}
                      className="h-4 w-4 accent-[#ff66c4]"
                    />
                    <span className={checked ? "font-semibold text-[#fa1fa6]" : ""}>{u.name}</span>
                  </label>
                </li>
              );
            })}
            {visible.length === 0 && (
              <li className="px-3 py-2 text-xs text-slate-400">—</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

