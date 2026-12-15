import id from "./id.json";
import en from "./en.json";
import zh from "./zh.json";
import type { Dictionary, Language } from "../types/languages";

export type { Dictionary, Language } from "../types/languages";

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: "id", label: "ID" },
  { code: "en", label: "EN" },
  { code: "zh", label: "中文" },
];

const dictionaries: Record<Language, Dictionary> = {
  id,
  en: en as Dictionary,
  zh: zh as Dictionary,
};

export function getDictionary(language: Language): Dictionary {
  return dictionaries[language] ?? dictionaries.id;
}
