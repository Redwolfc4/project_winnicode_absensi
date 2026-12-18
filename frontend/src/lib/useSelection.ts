"use client";

import { useCallback, useState } from "react";

/**
 * Seleksi baris tabel yang bertahan antar-halaman, tetapi ter-reset otomatis
 * saat `resetKey` berubah (filter/pencarian halaman berubah).
 */
export function useSelection(resetKey: string) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [prevResetKey, setPrevResetKey] = useState(resetKey);

  // Penyesuaian state saat render (pola resmi React untuk state turunan).
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setSelectedKeys(new Set());
  }

  const toggle = useCallback((key: string, checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const toggleAll = useCallback((keys: string[], checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => setSelectedKeys(new Set()), []);

  return { selectedKeys, toggle, toggleAll, clear, count: selectedKeys.size };
}
