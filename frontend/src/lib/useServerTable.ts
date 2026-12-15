"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { ServerTableState, SortDirection } from "../types/components/ui/table";

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_PER_PAGE = 10;

interface Options<R> {
  /** Kunci cache; `invalidateQueries({ queryKey: [key] })` menyegarkan semua variasi parameter. */
  key: string;
  /** Mengambil data untuk query string yang sudah dibentuk (tanpa tanda `?`). */
  fetcher: (queryString: string) => Promise<R>;
  /** Mengambil total baris (yang cocok dengan search/filter) dari respons. */
  total: (response: R) => number;
  defaultSort?: { sortBy: string; direction: SortDirection };
  /** Filter awal (mis. rentang tanggal default); kosong bila tidak diisi. */
  initialFilters?: Record<string, string>;
  enabled?: boolean;
}

/**
 * State dan fetch untuk tabel server-side: search (debounce), filter, sort, dan paginasi
 * semuanya dikirim sebagai parameter ke API. Tidak ada filter/sort/slice di client.
 */
export function useServerTable<R>({ key, fetcher, total, defaultSort, initialFilters, enabled = true }: Options<R>) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>(initialFilters ?? {});
  const [sortBy, setSortBy] = useState<string | null>(defaultSort?.sortBy ?? null);
  const [sortDirection, setSortDirection] = useState<SortDirection | null>(defaultSort?.direction ?? null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPageState] = useState(DEFAULT_PER_PAGE);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const state: ServerTableState = useMemo(
    () => ({ search: debouncedSearch, filters, sortBy, sortDirection, page, perPage }),
    [debouncedSearch, filters, sortBy, sortDirection, page, perPage],
  );

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (state.search) params.set("q", state.search);
    for (const [name, value] of Object.entries(state.filters)) {
      if (value) params.set(name, value);
    }
    if (state.sortBy) {
      params.set("sort_by", state.sortBy);
      params.set("sort_dir", state.sortDirection ?? "asc");
    }
    params.set("page", String(state.page));
    params.set("per_page", String(state.perPage));
    return params.toString();
  }, [state]);

  const query = useQuery({
    queryKey: [key, queryString],
    queryFn: () => fetcher(queryString),
    placeholderData: keepPreviousData,
    enabled,
  });

  const resetPage = () => setPage(1);
  const totalRows = query.data ? total(query.data) : 0;

  // Setelah hapus, halaman terakhir bisa kosong: mundur ke halaman terakhir yang masih ada.
  // (Penyesuaian state saat render, pola resmi React untuk state turunan.)
  const lastPage = Math.max(1, Math.ceil(totalRows / perPage));
  if (query.data && !query.isFetching && page > lastPage) setPage(lastPage);

  return {
    query,
    data: query.data,
    totalRows,
    search,
    setSearch: (value: string) => {
      setSearch(value);
      resetPage();
    },
    filters,
    setFilter: (name: string, value: string) => {
      setFilters((prev) => ({ ...prev, [name]: value }));
      resetPage();
    },
    sortBy,
    sortDirection,
    /** Klik header: kolom baru = asc, kolom yang sama = balik arah. */
    toggleSort: (column: string) => {
      if (sortBy === column) setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
      else {
        setSortBy(column);
        setSortDirection("asc");
      }
      resetPage();
    },
    page,
    setPage,
    perPage,
    setPerPage: (value: number) => {
      setPerPageState(value);
      resetPage();
    },
  };
}
