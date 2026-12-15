"use client";

/**
 * Status "animasi dimatikan": gabungan preferensi sistem (prefers-reduced-motion)
 * dan pilihan pengguna di widget aksesibilitas (class .a11y-no-motion di <html>).
 */
export const MOTION_EVENT = "absensiku:motion-change";
const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";
const DESKTOP_QUERY = "(min-width: 768px)";

export function isMotionReduced(): boolean {
  if (typeof window === "undefined") return false;
  return (
    document.documentElement.classList.contains("a11y-no-motion") ||
    window.matchMedia(REDUCE_QUERY).matches
  );
}

/** Dipanggil setiap status animasi atau layar berubah. Kompatibel dengan useSyncExternalStore. */
export function subscribeMotion(onChange: () => void): () => void {
  const queries = [REDUCE_QUERY, DESKTOP_QUERY].map((q) => window.matchMedia(q));
  queries.forEach((mq) => mq.addEventListener("change", onChange));
  window.addEventListener(MOTION_EVENT, onChange);
  return () => {
    queries.forEach((mq) => mq.removeEventListener("change", onChange));
    window.removeEventListener(MOTION_EVENT, onChange);
  };
}

export function notifyMotionChange() {
  window.dispatchEvent(new Event(MOTION_EVENT));
}
