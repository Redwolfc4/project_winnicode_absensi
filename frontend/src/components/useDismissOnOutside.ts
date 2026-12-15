"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Menutup panel saat pengguna menekan di luar panel dan di luar tombol pembukanya.
 * Tombol dikecualikan karena klik tombol sudah mengatur buka/tutup sendiri.
 */
export function useDismissOnOutside(
  open: boolean,
  panelRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
) {
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      dismissRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, panelRef, triggerRef]);
}
