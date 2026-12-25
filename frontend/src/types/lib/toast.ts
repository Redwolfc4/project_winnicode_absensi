import type { ToastItem, ToastVariant } from "../components/ui/toast";

export interface ToastStore {
  items: ToastItem[];
  push: (variant: ToastVariant, message: string, duration?: number) => void;
  dismiss: (id: number) => void;
}

