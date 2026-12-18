export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: number;
  variant: ToastVariant;
  message: string;
  /** ms sebelum hilang otomatis; error sengaja lebih lama agar sempat dibaca. */
  duration: number;
}
