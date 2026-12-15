"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppStore } from "../types/store/useAppStore";

export type { AppStore } from "../types/store/useAppStore";

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      token: null,
      theme: "light",
      language: "id",
      setToken: (token) => set({ token }),
      setLanguage: (language) => {
        if (typeof document !== "undefined") {
          document.documentElement.lang = language;
        }
        set({ language });
      },
      clearAuth: () => set({ token: null }),
      toggleTheme: () => {
        const next = get().theme === "dark" ? "light" : "dark";
        if (typeof document !== "undefined") {
          document.documentElement.classList.toggle("dark", next === "dark");
        }
        set({ theme: next });
      },
    }),
    { name: "absensiku-storage" }
  )
);
