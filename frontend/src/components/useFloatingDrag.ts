"use client";

import {
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

export const FLOAT_SIZE = 56;
const EDGE = 8;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Tombol mengambang yang bisa diseret ke mana saja. Posisi default ditentukan
 * oleh class CSS milik pemanggil; setelah diseret, posisi disimpan di state.
 * Klik setelah drag tidak dianggap klik (consumeClick).
 */
export function useFloatingDrag() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const movedRef = useRef(false);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = { startX: event.clientX, startY: event.clientY, originX: rect.left, originY: rect.top };
    movedRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!movedRef.current && Math.hypot(dx, dy) < 6) return;
    movedRef.current = true;
    setPos({
      x: clamp(drag.originX + dx, EDGE, window.innerWidth - FLOAT_SIZE - EDGE),
      y: clamp(drag.originY + dy, EDGE, window.innerHeight - FLOAT_SIZE - EDGE),
    });
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  /** true jika klik ini adalah akhir dari drag (jangan buka panel). */
  const consumeClick = () => {
    if (movedRef.current) {
      movedRef.current = false;
      return true;
    }
    return false;
  };

  const buttonStyle: CSSProperties | undefined = pos
    ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
    : undefined;

  /** Panel mengikuti tombol: di bawah tombol jika tombol di atas layar, di atas jika di bawah. */
  const panelStyleFor = (preferredWidth: number): CSSProperties | undefined => {
    if (!pos) return undefined;
    const width = Math.min(preferredWidth, window.innerWidth - 32);
    return {
      left: clamp(pos.x + FLOAT_SIZE / 2 - width / 2, 16, window.innerWidth - width - 16),
      right: "auto",
      ...(pos.y > window.innerHeight / 2
        ? { bottom: window.innerHeight - pos.y + 12, top: "auto" }
        : { top: pos.y + FLOAT_SIZE + 12, bottom: "auto" }),
    };
  };

  return {
    pointerHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
    consumeClick,
    buttonStyle,
    panelStyleFor,
  };
}
