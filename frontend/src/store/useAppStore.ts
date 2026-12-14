"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Language } from "../languages";

interface AppStore {
  token: string | null;
  theme: "light" | "dark";
  language: Language;
  setToken: (token: string | null) => void;
  setLanguage: (language: Language) => void;
  clearAuth: () => void;
  toggleTheme: () => void;
}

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
