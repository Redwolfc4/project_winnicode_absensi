import type { HeroProps } from "../../types/components/landing/LandingHero";

export function HeroIllustration({ className }: HeroProps) {
  return (
    <svg
      viewBox="0 0 560 420"
      className={className}
      role="img"
      aria-label="Ilustrasi dashboard absensi AbsensiKu"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="280" cy="210" r="190" className="fill-pink-100 dark:fill-pink-950/50" />
      <circle cx="500" cy="60" r="8" fill="#ff66c4" opacity="0.5" />
      <circle cx="50" cy="360" r="6" fill="#38bdf8" opacity="0.5" />

      {/* Kartu utama */}
      <rect
        x="60"
        y="70"
        width="440"
        height="290"
        rx="24"
        strokeWidth="2"
        className="fill-white stroke-slate-200 dark:fill-slate-900 dark:stroke-slate-800"
      />
      <path
        d="M60 94a24 24 0 0 1 24-24h392a24 24 0 0 1 24 24v32H60z"
        className="fill-slate-50 dark:fill-slate-800"
      />
      <circle cx="84" cy="98" r="5" fill="#ff66c4" />
      <circle cx="100" cy="98" r="5" fill="#fbbf24" />
      <circle cx="116" cy="98" r="5" fill="#34d399" />
      <rect x="150" y="90" width="120" height="16" rx="8" className="fill-slate-200 dark:fill-slate-700" />

      {/* Cincin jam */}
      <circle cx="170" cy="240" r="72" fill="none" strokeWidth="12" className="stroke-slate-200 dark:stroke-slate-700" />
      <circle
        cx="170"
        cy="240"
        r="72"
        fill="none"
        stroke="#ff66c4"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray="330 452"
        transform="rotate(-90 170 240)"
      />
      <line x1="170" y1="240" x2="170" y2="206" strokeWidth="5" strokeLinecap="round" className="stroke-slate-800 dark:stroke-slate-100" />
      <line x1="170" y1="240" x2="196" y2="240" strokeWidth="4" strokeLinecap="round" className="stroke-slate-800 dark:stroke-slate-100" />
      <circle cx="170" cy="240" r="6" fill="#ff66c4" />
      <text x="170" y="338" textAnchor="middle" fontSize="18" fontWeight="700" className="fill-slate-800 dark:fill-slate-100">
        08:05
      </text>
      <rect x="130" y="350" width="80" height="24" rx="12" className="fill-pink-100 dark:fill-pink-950" />
      <text x="170" y="366" textAnchor="middle" fontSize="12" fontWeight="600" fill="#fa1fa6">
        WIB
      </text>

      {/* Bar status */}
      <rect x="290" y="118" width="90" height="10" rx="5" className="fill-slate-300 dark:fill-slate-600" />
      <rect x="290" y="150" width="190" height="14" rx="7" className="fill-slate-100 dark:fill-slate-800" />
      <rect x="290" y="150" width="170" height="14" rx="7" fill="#34d399" />
      <rect x="290" y="200" width="190" height="14" rx="7" className="fill-slate-100 dark:fill-slate-800" />
      <rect x="290" y="200" width="110" height="14" rx="7" fill="#fbbf24" />
      <rect x="290" y="250" width="190" height="14" rx="7" className="fill-slate-100 dark:fill-slate-800" />
      <rect x="290" y="250" width="140" height="14" rx="7" fill="#38bdf8" />

      {/* Kartu mengambang */}
      <rect
        x="360"
        y="296"
        width="150"
        height="64"
        rx="16"
        strokeWidth="2"
        className="fill-white stroke-slate-200 dark:fill-slate-800 dark:stroke-slate-700"
      />
      <circle cx="386" cy="328" r="14" fill="#34d399" />
      <path d="M379 328l5 5 9-9" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="410" y="318" width="80" height="8" rx="4" className="fill-slate-300 dark:fill-slate-600" />
      <rect x="410" y="334" width="56" height="8" rx="4" className="fill-slate-200 dark:fill-slate-700" />

      <rect x="20" y="36" width="112" height="32" rx="16" fill="#ff66c4" />
      <rect x="36" y="50" width="60" height="6" rx="3" fill="#ffffff" opacity="0.85" />
    </svg>
  );
}
