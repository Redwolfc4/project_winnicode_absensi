"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ActionMenuItem, ActionMenuProps } from "../../types/components/ui/table";

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 4;

function EllipsisIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={`h-5 w-5 transition-transform duration-150 ${open ? "rotate-0" : "-rotate-90"}`}
    >
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  );
}

const itemClass = (variant: ActionMenuItem["variant"]) =>
  `flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition focus:outline-none ${
    variant === "danger"
      ? "text-rose-600 hover:bg-rose-50 focus:bg-rose-50 dark:hover:bg-rose-950/40 dark:focus:bg-rose-950/40"
      : "text-slate-700 hover:bg-slate-100 focus:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus:bg-slate-800"
  }`;

/**
 * Menu aksi (titik tiga) generik. Popover dirender di body dengan posisi `fixed` yang dihitung dari
 * tombol dan dijaga tetap di dalam viewport (membuka ke atas bila ruang bawah tidak cukup).
 */
export default function ActionMenu({ items, label }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setShown(false);
    setOpen(false);
  }, []);

  // Hitung posisi setelah menu terukur, sebelum dicat agar tidak berkedip.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return;
    const trigger = triggerRef.current.getBoundingClientRect();
    const menu = menuRef.current.getBoundingClientRect();
    const fitsBelow = trigger.bottom + TRIGGER_GAP + menu.height + VIEWPORT_MARGIN <= window.innerHeight;
    const top = fitsBelow ? trigger.bottom + TRIGGER_GAP : Math.max(VIEWPORT_MARGIN, trigger.top - TRIGGER_GAP - menu.height);
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, trigger.right - menu.width),
      window.innerWidth - menu.width - VIEWPORT_MARGIN,
    );
    setPosition({ top, left });
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, close]);

  useEffect(() => {
    if (shown) menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [shown]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="rounded-md p-1 text-slate-500 transition hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] dark:hover:text-slate-100"
      >
        <EllipsisIcon open={open} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: position?.top ?? 0, left: position?.left ?? 0, visibility: position ? "visible" : "hidden" }}
            className={`fixed z-50 min-w-40 origin-top-right overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl transition duration-150 ease-out dark:border-slate-700 dark:bg-slate-900 ${
              shown ? "scale-100 opacity-100" : "scale-95 opacity-0"
            }`}
          >
            {items.map((item) => {
              const content = (
                <>
                  {item.icon}
                  {item.label}
                </>
              );
              return item.href ? (
                <Link key={item.label} role="menuitem" href={item.href} onClick={close} className={itemClass(item.variant)}>
                  {content}
                </Link>
              ) : (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    item.onClick?.();
                  }}
                  className={itemClass(item.variant)}
                >
                  {content}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
