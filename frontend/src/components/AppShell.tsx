"use client";

import { useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import NotificationBell from "./notifications/NotificationBell";
import { DEFAULT_AVATAR_URL, NAV_ITEMS, SIDEBAR_BRAND } from "../data";
import { getDictionary, LANGUAGES, type Language } from "../languages";
import { apiFetch } from "../lib/api";
import { useLanguage } from "../lib/useLanguage";
import { useAppStore } from "../store/useAppStore";
import type { AppShellProps } from "../types/components/AppShell";

export default function AppShell({ children, user, title }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { theme, toggleTheme, setLanguage } = useAppStore();
  const language = useLanguage();
  const dict = getDictionary(language);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network errors on logout
    }
    queryClient.clear();
    router.push("/sign-in");
  };

  const navItems = NAV_ITEMS.filter(
    (item) => !item.allowedRoles || (user && item.allowedRoles.includes(user.role))
  );

  const languageSelect = (
    <select
      value={language}
      onChange={(e) => setLanguage(e.target.value as Language)}
      aria-label={dict.shell.language}
      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
    >
      {LANGUAGES.map((l) => (
        <option key={l.code} value={l.code}>
          {l.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950">
      <aside className="w-full md:w-64 shrink-0 bg-white dark:bg-slate-900 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
        <div>
          <Link href="/dashboard" className="flex items-center gap-2.5 mb-6">
            <Image
              src={SIDEBAR_BRAND.logoSrc}
              alt={SIDEBAR_BRAND.name}
              width={36}
              height={36}
              className="h-9 w-9 rounded-xl shadow-sm"
            />
            <div>
              <p className="font-bold text-base tracking-tight">{SIDEBAR_BRAND.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {SIDEBAR_BRAND.subtitle}
              </p>
            </div>
          </Link>

          <nav aria-label={dict.shell.primaryNav} className="flex md:flex-col gap-1.5 overflow-x-auto pb-2 md:pb-0">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${active
                      ? "bg-[#ff66c4] text-white shadow-sm"
                      : "text-slate-600 hover:bg-pink-50 hover:text-[#fa1fa6] dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                >
                  {dict.nav[item.labelKey]}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:flex flex-col gap-3 pt-6 border-t border-slate-200 dark:border-slate-800">
          {user && (
            <div className="flex items-center gap-3">
              <img
                src={user.photoUrl || DEFAULT_AVATAR_URL}
                alt={user.name}
                className="h-9 w-9 rounded-full object-cover border border-pink-200"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{user.name}</p>
                <p className="text-xs text-slate-500 truncate">
                  {user.jobTitle} {user.department ? `· ${user.department}` : ""}
                </p>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              type="button"
              aria-label={dict.shell.toggleTheme}
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {theme === "dark" ? dict.common.light : dict.common.dark}
            </button>
            {languageSelect}
            <button
              onClick={handleLogout}
              type="button"
              className="flex-1 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300 px-3 py-2 text-xs font-semibold hover:bg-rose-100 transition"
            >
              {dict.shell.logout}
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 mx-2 p-5 md:p-8">
        <header className="flex items-center justify-between gap-4 mb-6">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <div className="flex items-center gap-2">
            <NotificationBell />
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={toggleTheme}
              type="button"
              aria-label={dict.shell.toggleTheme}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs"
            >
              {theme === "dark" ? dict.common.light : dict.common.dark}
            </button>
            {languageSelect}
            <button
              onClick={handleLogout}
              type="button"
              className="rounded-lg bg-rose-50 text-rose-600 px-2.5 py-1.5 text-xs font-semibold"
            >
              {dict.shell.logout}
            </button>
          </div>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
