import type { ReactNode } from "react";
import type { User } from "../../models";

export interface AppShellProps {
  children: ReactNode;
  user: User | null;
  title: string;
  /** Tombol aksi halaman (mis. Ekspor CSV, Tambah) di kanan atas, di samping notifikasi. */
  actions?: ReactNode;
}
