"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppStore } from "../types/store/useAppStore";

export type { AppStore } from "../types/store/useAppStore";

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      theme: "light",
      language: "id",
      setLanguage: (language) => {
        if (typeof document !== "undefined") {
          document.documentElement.lang = language;
        }
        set({ language });
      },
      toggleTheme: () => {
        const next = get().theme === "dark" ? "light" : "dark";
        if (typeof document !== "undefined") {
          document.documentElement.classList.toggle("dark", next === "dark");
        }
        set({ theme: next });
      },
    }),
    {
      name: "absensiku-storage",
      // v1: token sesi dihapus dari localStorage. Buang nilai lama saat hidrasi.
      version: 1,
      migrate: (persisted) => {
        const { token: _legacyToken, ...rest } = (persisted ?? {}) as Record<string, unknown>;
        void _legacyToken;
        return rest as never;
      },
    }
  )
);
