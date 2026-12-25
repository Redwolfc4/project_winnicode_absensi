import type { SortDirection } from "../components/ui/table";

export interface UseServerTableOptions<R> {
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
