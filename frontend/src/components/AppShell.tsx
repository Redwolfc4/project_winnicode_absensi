"use client";

import { useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import NotificationBell from "./notifications/NotificationBell";
import ThemeSelect from "./ThemeSelect";
import ConfirmModal from "./ui/ConfirmModal";
import NavIcon from "./ui/NavIcon";
import LanguageSelect from "./ui/LanguageSelect";
import { DEFAULT_AVATAR_URL, NAV_ITEMS, SETTINGS_LINKS, SETTINGS_NAV_ITEM, SIDEBAR_BRAND } from "../data";
import { getDictionary, LANGUAGES, type Language } from "../languages";
import { apiFetch } from "../lib/api";
import { useLanguage } from "../lib/useLanguage";
import { useMyPermissions } from "../hooks/usePermission";
import { useAppStore } from "../store/useAppStore";
import type { AppShellProps } from "../types/components/AppShell";

export default function AppShell({ children, user, title, actions }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { setLanguage } = useAppStore();
  const language = useLanguage();
  const dict = getDictionary(language);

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

  const { data: myPermissions, isLoading: permissionsLoading } = useMyPermissions();
  const navItems = NAV_ITEMS.filter((item) => {
    if (item.allowedRoles && !(user && item.allowedRoles.includes(user.role))) return false;
    // Saat permission masih dimuat, tampilkan berdasarkan role saja (hindari menu kosong berkedip).
    if (!permissionsLoading && item.permission && myPermissions && !myPermissions.has(item.permission)) {
      return false;
    }
    return true;
  });

  const showSettings =
    permissionsLoading ||
    !SETTINGS_NAV_ITEM.permission ||
    !myPermissions ||
    myPermissions.has(SETTINGS_NAV_ITEM.permission);

  const activeItem = [...NAV_ITEMS, SETTINGS_NAV_ITEM].find((item) => item.href === pathname);
  const settingsActive =
    pathname === SETTINGS_NAV_ITEM.href || SETTINGS_LINKS.some((item) => item.href === pathname);

  const languageSelect = (
    <LanguageSelect
      value={language}
      options={LANGUAGES}
      onChange={(code) => setLanguage(code as Language)}
      label={dict.shell.language}
    />
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950">
      <aside className="w-full md:w-64 shrink-0 bg-white dark:bg-slate-900 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between md:sticky md:top-0 md:h-screen md:overflow-y-auto">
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
                  className={`whitespace-nowrap flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${active
                      ? "bg-[#ff66c4] text-white shadow-sm"
                      : "text-slate-600 hover:bg-pink-50 hover:text-[#fa1fa6] dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                >
                  <NavIcon name={item.icon} className="h-[18px] w-[18px] shrink-0" />
                  {dict.nav[item.labelKey]}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:flex flex-col gap-3 pt-6 border-t border-slate-200 dark:border-slate-800">
          {showSettings && (
            <Link
              href={SETTINGS_NAV_ITEM.href}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${settingsActive
                  ? "bg-[#ff66c4] text-white shadow-sm"
                  : "text-slate-600 hover:bg-pink-50 hover:text-[#fa1fa6] dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
            >
              <NavIcon name={SETTINGS_NAV_ITEM.icon} className="h-[18px] w-[18px] shrink-0" />
              {dict.nav[SETTINGS_NAV_ITEM.labelKey]}
            </Link>
          )}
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
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <ThemeSelect />
              {languageSelect}
            </div>
            <button
              onClick={() => setShowLogoutConfirm(true)}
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
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
            {activeItem && <NavIcon name={activeItem.icon} className="h-6 w-6 shrink-0 text-[#fa1fa6]" />}
            {title}
          </h1>
          <div className="flex items-center gap-2">
            {actions}
            <NotificationBell />
          <div className="flex md:hidden items-center gap-2">
            {showSettings && (
              <Link
                href={SETTINGS_NAV_ITEM.href}
                aria-label={dict.nav.settings}
                className={`rounded-lg p-2 transition ${settingsActive ? "bg-[#ff66c4] text-white" : "text-slate-600 dark:text-slate-300"}`}
              >
                <NavIcon name={SETTINGS_NAV_ITEM.icon} className="h-5 w-5" />
              </Link>
            )}
            <ThemeSelect />
            {languageSelect}
            <button
              onClick={() => setShowLogoutConfirm(true)}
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
      <ConfirmModal
        open={showLogoutConfirm}
        title={dict.shell.confirmLogoutTitle}
        message={dict.shell.confirmLogoutBody.replace(
          "{name}",
          user?.name ?? user?.email ?? "",
        )}
        confirmLabel={dict.shell.logout}
        confirmVariant="primary"
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={() => {
          setShowLogoutConfirm(false);
          void handleLogout();
        }}
      />
    </div>
  );
}
