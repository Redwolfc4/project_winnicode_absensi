"use client";

import { useSyncExternalStore } from "react";
import type { Language } from "../languages";
import { useAppStore } from "../store/useAppStore";

const emptySubscribe = () => () => {};

export function useLanguage(): Language {
  const language = useAppStore((s) => s.language);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  return mounted ? language : "id";
}
