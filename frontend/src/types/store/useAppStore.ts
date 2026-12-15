import type { Language } from "../languages";

export interface AppStore {
  theme: "light" | "dark";
  language: Language;
  setLanguage: (language: Language) => void;
  toggleTheme: () => void;
}
