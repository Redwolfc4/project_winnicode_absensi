import type { ReactNode } from "react";

export type SortDirection = "asc" | "desc";

export interface DataTableColumn<T> {
  key: string;
  label: string;
  /** true = header bisa diklik; urutan dilakukan server (kolom `key` dikirim sebagai `sort_by`). */
  sortable?: boolean;
  className?: string;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  sortBy?: string | null;
  sortDirection?: SortDirection | null;
  onSort?: (key: string) => void;
  /** Tampilkan hanya N baris teratas; baris lain tidak dirender. */
  limit?: number;
  /** Tampilkan kolom checkbox seleksi baris + checkbox header (select all halaman ini). */
  selectable?: boolean;
  selectedKeys?: ReadonlySet<string>;
  onToggleRow?: (key: string, checked: boolean) => void;
  onToggleAll?: (checked: boolean) => void;
  selectAllLabel?: string;
  selectRowLabel?: string;
  /** Tinggi wadah: "fill" = rentang viewport (default), "normal" = mengikuti isi tabel. */
  heightMode?: "fill" | "normal";
  /** Kelas tambahan untuk wadah tabel (kustomisasi lewat props). */
  containerClassName?: string;
  /** Dipanggil saat baris diklik dua kali (mis. buka modal detail). */
  onRowDoubleClick?: (row: T) => void;
  /** Item menu konteks saat baris diklik kanan (`onContextMenu`). */
  rowContextMenu?: (row: T) => ActionMenuItem[];
  emptyText: string;
  loadingText: string;
}

export interface PaginationProps {
  page: number;
  perPage: number;
  total: number;
  onPageChange: (page: number) => void;
  onPerPageChange: (perPage: number) => void;
  perPageOptions?: readonly number[];
}

export type ActionMenuVariant = "default" | "danger";

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  /** Pakai salah satu: `href` (tautan) atau `onClick` (aksi). */
  href?: string;
  onClick?: () => void;
  variant?: ActionMenuVariant;
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  /** Label aksesibilitas tombol titik tiga. */
  label: string;
}

export interface FilterOption {
  value: string;
  label: string;
}

/** Ikon filter sesuai kolom yang disaring; "lines" = ikon filter umum (tiga garis menyempit). */
export type FilterIconName = "lines" | "status" | "role" | "department";

export interface FilterConfig {
  key: string;
  icon?: FilterIconName;
  label: string;
  options: FilterOption[];
  value: string;
}

export interface TableFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  filters?: FilterConfig[];
  onFilterChange?: (key: string, value: string) => void;
}

/** Parameter daftar server-side yang dikirim sebagai query string. */
export interface ServerTableState {
  search: string;
  filters: Record<string, string>;
  sortBy: string | null;
  /** Null = belum memilih arah sort (default netral, tidak asc/desc). */
  sortDirection: SortDirection | null;
  page: number;
  perPage: number;
}

export interface ModalAction {
  label: string;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  loading?: boolean;
  disabled?: boolean;
  /** id form untuk tombol submit di luar `<form>` (atribut HTML `form`). */
  form?: string;
}
