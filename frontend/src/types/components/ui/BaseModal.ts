import type { CSSProperties, ReactNode, RefObject } from "react";

export type BaseModalProps = {
  open: boolean;
  onClose: () => void;
  /** Tombol pembuka. Klik di tombol ini tidak dihitung sebagai "klik di luar". */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Id untuk role="dialog"; wajib agar tombol pembuka bisa memakai aria-controls. */
  id: string;
  /** Header default: judul + tombol tutup. Kosongkan `title` jika memakai `header` sendiri. */
  title?: string;
  /** Header kustom; menggantikan header default. */
  header?: ReactNode;
  /** Area isi utama. */
  children: ReactNode;
  /** Area footer opsional (tombol aksi, catatan, dan sejenisnya). */
  footer?: ReactNode;
  /** Ikon/teks untuk tombol tutup di header default. */
  closeLabel?: string;
  /** Posisi dan ukuran panel (misalnya dari hook drag). */
  style?: CSSProperties;
  /** Class tambahan untuk kontainer panel. */
  className?: string;
  /** Tutup saat klik di luar panel (default true). */
  closeOnOutside?: boolean;
  /** Tutup saat tombol Escape (default true). */
  closeOnEscape?: boolean;
  /** Kembalikan fokus ke pembuka saat ditutup lewat Escape atau tombol tutup (default true). */
  returnFocus?: boolean;
};
