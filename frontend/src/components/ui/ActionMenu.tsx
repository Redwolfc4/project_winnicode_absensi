"use client";

import Link from "next/link";
import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
  `flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm transition focus:outline-none ${
    variant === "danger"
      ? "text-rose-600 hover:bg-rose-50 focus:bg-rose-50 dark:hover:bg-rose-950/40 dark:focus:bg-rose-950/40"
      : "text-slate-700 hover:bg-slate-100 focus:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus:bg-slate-800"
  }`;

/**
 * Menu popover mengambang yang dipakai bersama oleh tombol titik-tiga (`ActionMenu`),
 * dropdown tombol hover/klik (`DropdownActionMenu`), dan menu klik-kanan baris tabel (`DataTable`).
 */
export function FloatingMenu({
  open,
  items,
  anchorPoint,
  triggerRef,
  onClose,
  focusOnOpen = true,
  onMouseEnter,
  onMouseLeave,
}: {
  open: boolean;
  items: ActionMenuItem[];
  anchorPoint?: { x: number; y: number } | null;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  focusOnOpen?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const anchorX = anchorPoint?.x;
  const anchorY = anchorPoint?.y;

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const menu = menuRef.current.getBoundingClientRect();

    let top = VIEWPORT_MARGIN;
    let left = VIEWPORT_MARGIN;

    if (anchorX !== undefined && anchorY !== undefined) {
      const fitsBelow = anchorY + menu.height + VIEWPORT_MARGIN <= window.innerHeight;
      top = fitsBelow ? anchorY : Math.max(VIEWPORT_MARGIN, anchorY - menu.height);
      left = Math.min(
        Math.max(VIEWPORT_MARGIN, anchorX),
        window.innerWidth - menu.width - VIEWPORT_MARGIN,
      );
    } else if (triggerRef?.current) {
      const trigger = triggerRef.current.getBoundingClientRect();
      const fitsBelow = trigger.bottom + TRIGGER_GAP + menu.height + VIEWPORT_MARGIN <= window.innerHeight;
      top = fitsBelow
        ? trigger.bottom + TRIGGER_GAP
        : Math.max(VIEWPORT_MARGIN, trigger.top - TRIGGER_GAP - menu.height);
      left = Math.min(
        Math.max(VIEWPORT_MARGIN, trigger.right - menu.width),
        window.innerWidth - menu.width - VIEWPORT_MARGIN,
      );
    }

    setPosition({ top, left });
    const frame = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(frame);
      setShown(false);
      setPosition(null);
    };
  }, [open, anchorX, anchorY, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const triggerEl = triggerRef?.current;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerEl?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        triggerEl?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [open, onClose, triggerRef]);

  useEffect(() => {
    if (shown && focusOnOpen) {
      menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    }
  }, [shown, focusOnOpen]);

  if (!open || items.length === 0) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ top: position?.top ?? 0, left: position?.left ?? 0, visibility: position ? "visible" : "hidden" }}
      className={`fixed z-50 min-w-44 origin-top-right overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl transition duration-150 ease-out dark:border-slate-700 dark:bg-slate-900 ${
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
          <Link key={item.label} role="menuitem" href={item.href} onClick={onClose} className={itemClass(item.variant)}>
            {content}
          </Link>
        ) : (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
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
  );
}

/**
 * Tombol dropdown berbasis `FloatingMenu` yang terbuka baik saat diklik maupun di-hover.
 */
export function DropdownActionMenu({
  label,
  items,
  icon,
  disabled = false,
  hoverOpen = true,
  className = "",
}: {
  label: string;
  items: ActionMenuItem[];
  icon?: ReactNode;
  disabled?: boolean;
  hoverOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [focusFirst, setFocusFirst] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const close = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, []);

  const scheduleClose = () => {
    clearTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 150);
  };

  useEffect(() => () => clearTimer(), []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseEnter={() => {
          if (!hoverOpen || disabled) return;
          clearTimer();
          setFocusFirst(false);
          setOpen(true);
        }}
        onMouseLeave={() => {
          if (hoverOpen) scheduleClose();
        }}
        onClick={() => {
          if (disabled) return;
          clearTimer();
          setFocusFirst(true);
          setOpen((prev) => !prev);
        }}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold transition hover:border-pink-400/70 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-pink-500/60 dark:hover:bg-slate-800 ${className}`}
      >
        {icon}
        <span>{label}</span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <FloatingMenu
        open={open}
        items={items}
        triggerRef={triggerRef}
        focusOnOpen={focusFirst}
        onClose={close}
        onMouseEnter={clearTimer}
        onMouseLeave={hoverOpen ? scheduleClose : undefined}
      />
    </>
  );
}

/**
 * Menu aksi (titik tiga) generik. Popover dirender di body dengan posisi `fixed` yang dihitung dari
 * tombol dan dijaga tetap di dalam viewport.
 */
export default function ActionMenu({ items, label }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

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
      <FloatingMenu open={open} items={items} triggerRef={triggerRef} onClose={close} />
    </>
  );
}
