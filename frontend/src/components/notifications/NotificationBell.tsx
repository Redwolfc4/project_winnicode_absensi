"use client";

import { useRef, useState } from "react";
import NavIcon from "../ui/NavIcon";
import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import { useDismissOnOutside } from "../useDismissOnOutside";
import { useMarkAllRead, useMarkRead, useNotifications } from "../../hooks/useNotifications";

export default function NotificationBell() {
  const dict = getDictionary(useLanguage());
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { data } = useNotifications();
  const markRead = useMarkRead();
  const markAllRead = useMarkAllRead();
  useDismissOnOutside(open, panelRef, triggerRef, () => setOpen(false));

  const unread = data?.unread ?? 0;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={dict.shell.notifications}
        aria-expanded={open}
        aria-controls="notification-panel"
        className="relative rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs"
      >
        <NavIcon name="bell" className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[1.1rem] rounded-full bg-[#fa1fa6] px-1 text-[10px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          ref={panelRef}
          id="notification-panel"
          className="absolute right-0 z-30 mt-2 w-80 max-h-96 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800">
            <p className="text-sm font-semibold">{dict.shell.notifications}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                className="text-xs text-[#fa1fa6] hover:underline"
              >
                {dict.shell.markAllRead}
              </button>
            )}
          </div>
          {data?.items.length ? (
            <ul>
              {data.items.map((n) => (
                <li key={n.id} className={n.read ? "opacity-60" : ""}>
                  <button
                    type="button"
                    onClick={() => !n.read && markRead.mutate(n.id)}
                    className="block w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body && <p className="text-xs text-slate-600 dark:text-slate-400">{n.body}</p>}
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {new Date(n.created_at).toLocaleString()}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-center text-xs text-slate-500">{dict.shell.notificationsEmpty}</p>
          )}
        </div>
      )}
    </div>
  );
}
