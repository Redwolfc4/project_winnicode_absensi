"use client";

import { useState } from "react";
import { getDictionary } from "../languages";
import { useLanguage } from "../lib/useLanguage";
import { readPrefs, savePrefs } from "./AccessibilityWidget";
import type { ThemePref } from "../types/components/AccessibilityWidget";

function ThemeIcon({ theme }: { theme: ThemePref }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "h-4 w-4",
    "aria-hidden": true,
  };
  if (theme === "light") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  if (theme === "dark") {
    return (
      <svg {...common}>
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

/** Pemilih tema Sistem/Terang/Gelap dengan ikon sesuai pilihan; berbagi penyimpanan dengan widget aksesibilitas. */
export default function ThemeSelect({ className = "" }: { className?: string }) {
  const dict = getDictionary(useLanguage());
  const [theme, setTheme] = useState<ThemePref>(() => readPrefs().theme);

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <span
        className="pointer-events-none absolute left-2.5 flex items-center text-slate-500"
        aria-hidden="true"
      >
        <ThemeIcon theme={theme} />
      </span>
      <select
        value={theme}
        onChange={(e) => {
          const next = e.target.value as ThemePref;
          setTheme(next);
          savePrefs({ ...readPrefs(), theme: next });
        }}
        aria-label={dict.shell.toggleTheme}
        className="cursor-pointer appearance-none rounded-lg border border-slate-200 bg-white py-1.5 pr-8 pl-9 text-xs transition hover:border-pink-400/70 focus:outline-none focus:ring-2 focus:ring-[#ff66c4] dark:border-slate-700 dark:bg-slate-900 dark:hover:border-pink-500/60"
      >
        <option value="system">{dict.a11y.themeSystem}</option>
        <option value="light">{dict.a11y.themeLight}</option>
        <option value="dark">{dict.a11y.themeDark}</option>
      </select>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-500"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}
