"use client";

import { create } from "zustand";
import type { ToastItem, ToastVariant } from "../types/components/ui/toast";

const MAX_VISIBLE = 4;
const DURATION: Record<ToastVariant, number> = { success: 4000, info: 4000, warning: 6000, error: 7000 };

interface ToastStore {
  items: ToastItem[];
  push: (variant: ToastVariant, message: string, duration?: number) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastStore>((set) => ({
  items: [],
  push: (variant, message, duration = DURATION[variant]) =>
    set((s) => ({
      // Pesan identik yang masih tampil tidak digandakan (mis. klik berulang).
      items: s.items.some((t) => t.variant === variant && t.message === message)
        ? s.items
        : [...s.items, { id: nextId++, variant, message, duration }].slice(-MAX_VISIBLE),
    })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

/** Dipanggil dari mana saja (di luar komponen juga): `toast.success("Tersimpan")`. */
export const toast = {
  success: (message: string) => useToastStore.getState().push("success", message),
  error: (message: string) => useToastStore.getState().push("error", message),
  warning: (message: string) => useToastStore.getState().push("warning", message),
  info: (message: string) => useToastStore.getState().push("info", message),
};
