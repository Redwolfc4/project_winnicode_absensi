"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import AppShell from "../../components/AppShell";
import LogoutButton from "../../components/LogoutButton";
import AdminTools from "../../components/settings/AdminTools";
import ThemeSelect from "../../components/ThemeSelect";
import NavIcon from "../../components/ui/NavIcon";
import LanguageSelect from "../../components/ui/LanguageSelect";
import { SETTINGS_LINKS, SETTINGS_NAV_ITEM, filterVisibleNavItems } from "../../data";
import { useMyPermissions } from "../../hooks/usePermission";
import { getDictionary, LANGUAGES, type Language } from "../../languages";
import { useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { useAppStore } from "../../store/useAppStore";
import type { NavItem } from "../../types/data/components/app-shell";

export default function PengaturanPage() {
  const router = useRouter();
  const { data, isError } = useMeQuery();
  const { data: myPermissions, isLoading: permissionsLoading } = useMyPermissions();
  const language = useLanguage();
  const dict = getDictionary(language);
  const { setLanguage } = useAppStore();

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const links = filterVisibleNavItems(SETTINGS_LINKS, data?.role, myPermissions, permissionsLoading);

  const card = (item: NavItem) => (
    <Link
      key={item.href}
      href={item.href}
      className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 transition hover:border-pink-300 hover:shadow-sm"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-[#fa1fa6] dark:bg-slate-800">
        <NavIcon name={item.icon} className="h-5 w-5" />
      </span>
      <span className="font-medium">{dict.nav[item.labelKey]}</span>
    </Link>
  );

  return (
    <AppShell user={data || null} title={dict.nav[SETTINGS_NAV_ITEM.labelKey]}>
      <div className="space-y-5">
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${links.length >= 3 ? "lg:grid-cols-3" : ""} gap-4`}>
          {links.map(card)}
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{dict.shell.toggleTheme}</span>
            <ThemeSelect />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <span className="text-sm font-medium">{dict.shell.language}</span>
            <LanguageSelect
              value={language}
              options={LANGUAGES}
              onChange={(code) => setLanguage(code as Language)}
              label={dict.shell.language}
            />
          </div>
        </div>

        <AdminTools />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white p-5 dark:border-rose-900/50 dark:bg-slate-900">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{dict.shell.logout}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {data ? `${data.name} (${data.email})` : ""}
            </p>
          </div>
          <LogoutButton
            userName={data?.name ?? data?.email}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
          />
        </div>
      </div>
    </AppShell>
  );
}
