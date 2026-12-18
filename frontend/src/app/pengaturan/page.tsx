"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import AppShell from "../../components/AppShell";
import AdminTools from "../../components/settings/AdminTools";
import ThemeSelect from "../../components/ThemeSelect";
import NavIcon from "../../components/ui/NavIcon";
import LanguageSelect from "../../components/ui/LanguageSelect";
import { SETTINGS_LINKS, SETTINGS_NAV_ITEM } from "../../data";
import { getDictionary, LANGUAGES, type Language } from "../../languages";
import { useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { useAppStore } from "../../store/useAppStore";
import type { NavItem } from "../../types/data/components/app-shell";

export default function PengaturanPage() {
  const router = useRouter();
  const { data, isError } = useMeQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const { setLanguage } = useAppStore();

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const links = SETTINGS_LINKS;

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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
      </div>
    </AppShell>
  );
}
