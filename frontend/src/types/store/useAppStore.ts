import type { Language } from "../languages";

export interface AppStore {
  token: string | null;
  theme: "light" | "dark";
  language: Language;
  setToken: (token: string | null) => void;
  setLanguage: (language: Language) => void;
  clearAuth: () => void;
  toggleTheme: () => void;
}
