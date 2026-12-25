import type { ChangeEvent } from "react";
import type {
  FlagProps,
  LanguageSelectProps,
} from "../../types/components/landing/LanguageSelect";

// Bendera SVG sederhana (tanpa emoji) untuk setiap kode bahasa.
function Flag({ code }: FlagProps) {
  const common = "h-4 w-6 rounded-[3px] object-cover shadow-sm ring-1 ring-black/10";
  if (code === "id") {
    return (
      <svg viewBox="0 0 30 20" className={common} aria-hidden="true">
        <rect width="30" height="10" fill="#E70011" />
        <rect y="10" width="30" height="10" fill="#FFFFFF" />
      </svg>
    );
  }
  if (code === "en") {
    return (
      <svg viewBox="0 0 60 30" className={common} aria-hidden="true">
        <clipPath id="uk-s"><path d="M0,0 v30 h60 v-30 z" /></clipPath>
        <clipPath id="uk-t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
        <g clipPath="url(#uk-s)">
          <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
          <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
          <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#uk-t)" stroke="#C8102E" strokeWidth="4" />
          <path d="M30,0 v30 M0,15 h60" stroke="#FFFFFF" strokeWidth="10" />
          <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
        </g>
      </svg>
    );
  }
  // zh: bendera Tiongkok
  return (
    <svg viewBox="0 0 30 20" className={common} aria-hidden="true">
      <defs>
        <polygon
          id="cn-star"
          points="0,-1 0.2245,-0.309 0.9511,-0.309 0.3633,0.118 0.5878,0.809 0,0.382 -0.5878,0.809 -0.3633,0.118 -0.9511,-0.309 -0.2245,-0.309"
        />
      </defs>
      <rect width="30" height="20" fill="#DE2910" />
      <use href="#cn-star" fill="#FFDE00" transform="translate(5 5) scale(2.6)" />
      <use href="#cn-star" fill="#FFDE00" transform="translate(11 2) scale(0.9)" />
      <use href="#cn-star" fill="#FFDE00" transform="translate(13 4) scale(0.9)" />
      <use href="#cn-star" fill="#FFDE00" transform="translate(13 7) scale(0.9)" />
      <use href="#cn-star" fill="#FFDE00" transform="translate(11 9) scale(0.9)" />
    </svg>
  );
}

export default function LanguageSelect({
  value,
  options,
  onChange,
  label,
}: LanguageSelectProps) {
  return (
    <div className="relative inline-flex items-center">
      <span className="pointer-events-none absolute left-2.5 flex items-center" aria-hidden="true">
        <Flag code={value} />
      </span>
      <select
        value={value}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
        aria-label={label}
        className="cursor-pointer appearance-none rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-8 text-xs font-semibold leading-none transition hover:border-pink-400/70 focus:outline-none focus:ring-2 focus:ring-[#ff66c4] dark:border-slate-700 dark:bg-slate-900 dark:hover:border-pink-500/60"
      >
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.label}
          </option>
        ))}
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
