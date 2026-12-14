import type { ReactNode } from "react";

const SURFACE = "fill-white stroke-slate-200 dark:fill-slate-900 dark:stroke-slate-700";
const BAR = "fill-slate-200 dark:fill-slate-700";
const BAR_STRONG = "fill-slate-300 dark:fill-slate-600";
const PINK = "#ff66c4";
const PINK_DARK = "#fa1fa6";
const EMERALD = "#34d399";
const AMBER = "#fbbf24";
const ROSE = "#fb7185";
const SKY = "#38bdf8";

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 320 180"
      role="img"
      aria-label={label}
      className="block w-full h-auto rounded-xl"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="320" height="180" rx="12" className="fill-pink-50 dark:fill-slate-800/70" />
      {children}
    </svg>
  );
}

function ClockScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <circle cx="110" cy="88" r="48" fill="none" strokeWidth="8" className="stroke-slate-200 dark:stroke-slate-700" />
      <circle cx="110" cy="88" r="48" fill="none" stroke={PINK} strokeWidth="8" strokeLinecap="round" strokeDasharray="210 302" transform="rotate(-90 110 88)" />
      <line x1="110" y1="88" x2="110" y2="62" strokeWidth="4" strokeLinecap="round" className="stroke-slate-800 dark:stroke-slate-100" />
      <line x1="110" y1="88" x2="128" y2="88" strokeWidth="3.5" strokeLinecap="round" className="stroke-slate-800 dark:stroke-slate-100" />
      <circle cx="110" cy="88" r="5" fill={PINK} />
      <text x="110" y="162" textAnchor="middle" fontSize="12" fontWeight="700" fill={PINK_DARK}>WIB</text>
      <rect x="190" y="58" width="100" height="34" rx="17" fill={PINK} />
      <rect x="212" y="72" width="56" height="6" rx="3" fill="#ffffff" opacity="0.9" />
      <rect x="190" y="104" width="100" height="34" rx="17" className={SURFACE} strokeWidth="2" />
      <rect x="212" y="118" width="56" height="6" rx="3" className={BAR_STRONG} />
    </Frame>
  );
}

function ChartScene({ label }: { label: string }) {
  const bars = [
    { x: 60, h: 84, c: EMERALD },
    { x: 110, h: 52, c: AMBER },
    { x: 160, h: 30, c: ROSE },
    { x: 210, h: 64, c: SKY },
  ];
  return (
    <Frame label={label}>
      <rect x="40" y="26" width="96" height="8" rx="4" className={BAR_STRONG} />
      <rect x="40" y="40" width="60" height="6" rx="3" className={BAR} />
      <rect x="40" y="150" width="240" height="2" className={BAR_STRONG} />
      {bars.map((b) => (
        <rect key={b.x} x={b.x} y={150 - b.h} width="36" height={b.h} rx="6" fill={b.c} />
      ))}
    </Frame>
  );
}

function TaskScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <rect x="50" y="24" width="220" height="132" rx="14" strokeWidth="2" className={SURFACE} />
      {[0, 1].map((i) => (
        <g key={i}>
          <circle cx="76" cy={52 + i * 28} r="9" fill={EMERALD} />
          <path d={`M71.5 ${52 + i * 28}l3.5 3.5 6-7`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="96" y={48 + i * 28} width={140 - i * 30} height="8" rx="4" className={BAR_STRONG} />
        </g>
      ))}
      <circle cx="76" cy="108" r="9" fill="none" strokeWidth="2.5" className="stroke-slate-300 dark:stroke-slate-600" />
      <rect x="96" y="104" width="100" height="8" rx="4" className={BAR} />
      <rect x="70" y="130" width="180" height="10" rx="5" className={BAR} />
      <rect x="70" y="130" width="124" height="10" rx="5" fill={PINK} />
    </Frame>
  );
}

function HelpScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <rect x="40" y="30" width="150" height="48" rx="14" strokeWidth="2" className={SURFACE} />
      <rect x="56" y="46" width="100" height="7" rx="3.5" className={BAR_STRONG} />
      <rect x="56" y="60" width="64" height="6" rx="3" className={BAR} />
      <rect x="130" y="100" width="150" height="48" rx="14" fill={PINK} />
      <rect x="146" y="116" width="100" height="7" rx="3.5" fill="#fff" opacity="0.9" />
      <rect x="146" y="130" width="64" height="6" rx="3" fill="#fff" opacity="0.6" />
      <rect x="214" y="40" width="64" height="24" rx="12" fill={AMBER} />
      <rect x="228" y="49" width="36" height="6" rx="3" fill="#fff" opacity="0.9" />
    </Frame>
  );
}

function CalendarScene({ label }: { label: string }) {
  const marks: Record<string, string> = {
    "2,0": EMERALD, "3,0": EMERALD, "4,0": EMERALD, "1,1": EMERALD, "2,1": AMBER,
    "3,1": EMERALD, "4,1": EMERALD, "0,2": EMERALD, "1,2": ROSE, "2,2": EMERALD, "3,2": SKY,
  };
  const cells: ReactNode[] = [];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 7; i++) {
      const key = `${i},${j}`;
      cells.push(
        <circle key={key} cx={84 + i * 25} cy={82 + j * 25} r="7.5" fill={marks[key]} className={marks[key] ? undefined : BAR} />,
      );
    }
  }
  return (
    <Frame label={label}>
      <rect x="60" y="22" width="200" height="140" rx="14" strokeWidth="2" className={SURFACE} />
      <path d="M60 36a14 14 0 0 1 14-14h172a14 14 0 0 1 14 14v18H60z" fill={PINK} />
      <rect x="80" y="34" width="70" height="8" rx="4" fill="#fff" opacity="0.9" />
      {cells}
      <circle cx="234" cy="157" r="9" fill="none" stroke={PINK} strokeWidth="2.5" />
    </Frame>
  );
}

function ExportScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <rect x="36" y="28" width="176" height="124" rx="12" strokeWidth="2" className={SURFACE} />
      <path d="M36 40a12 12 0 0 1 12-12h152a12 12 0 0 1 12 12v16H36z" className="fill-pink-100 dark:fill-pink-950/70" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x="52" y={72 + i * 20} width="40" height="7" rx="3.5" className={BAR_STRONG} />
          <rect x="104" y={72 + i * 20} width="52" height="7" rx="3.5" className={BAR} />
          <rect x="168" y={72 + i * 20} width="28" height="7" rx="3.5" className={BAR} />
        </g>
      ))}
      <rect x="224" y="76" width="64" height="76" rx="10" strokeWidth="2" className={SURFACE} />
      <text x="256" y="122" textAnchor="middle" fontSize="16" fontWeight="800" fill={PINK_DARK}>CSV</text>
      <circle cx="256" cy="56" r="16" fill={EMERALD} />
      <path d="M256 48v14m-6-6 6 6 6-6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

function ProfileScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <rect x="70" y="24" width="180" height="132" rx="14" strokeWidth="2" className={SURFACE} />
      <circle cx="160" cy="68" r="28" className="fill-pink-100 dark:fill-pink-950/70" />
      <circle cx="160" cy="62" r="10" fill={PINK} />
      <path d="M142 88a18 14 0 0 1 36 0z" fill={PINK} />
      <circle cx="184" cy="88" r="10" fill={PINK_DARK} />
      <circle cx="184" cy="88" r="4" fill="none" stroke="#fff" strokeWidth="2" />
      <rect x="120" y="108" width="80" height="8" rx="4" className={BAR_STRONG} />
      <rect x="132" y="124" width="56" height="6" rx="3" className={BAR} />
      <rect x="140" y="138" width="40" height="6" rx="3" className={BAR} />
    </Frame>
  );
}

function SecureScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <path d="M130 28l56 20v40c0 30-24 48-56 58-32-10-56-28-56-58V48z" strokeWidth="4" stroke={PINK} className="fill-white dark:fill-slate-900" />
      <path d="M104 90l18 18 34-36" fill="none" stroke={EMERALD} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="216" y="64" width="84" height="44" rx="10" strokeWidth="2" className={SURFACE} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={234 + i * 16} cy="86" r="4.5" fill={PINK} />
      ))}
      <rect x="216" y="118" width="60" height="8" rx="4" className={BAR_STRONG} />
    </Frame>
  );
}

const FEATURE_SCENES = [ClockScene, ChartScene, TaskScene, HelpScene, CalendarScene, ExportScene, ProfileScene, SecureScene];

export function FeatureArt({ index, label }: { index: number; label: string }) {
  const Scene = FEATURE_SCENES[index];
  return Scene ? <Scene label={label} /> : null;
}

function AdminScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <path d="M160 62v28M160 90H90v26M160 90v26M160 90h70v26" fill="none" strokeWidth="3" className="stroke-slate-300 dark:stroke-slate-600" />
      <circle cx="160" cy="44" r="20" fill={PINK} />
      <path d="M150 48l4-12 6 8 6-8 4 12z" fill="#fff" />
      <circle cx="90" cy="130" r="15" fill={SKY} />
      <circle cx="160" cy="130" r="15" fill={EMERALD} />
      <circle cx="230" cy="130" r="15" fill={AMBER} />
    </Frame>
  );
}

function SubAdminScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <rect x="64" y="30" width="130" height="128" rx="12" strokeWidth="2" className={SURFACE} />
      <rect x="104" y="22" width="50" height="16" rx="8" fill={PINK} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <circle cx="86" cy={66 + i * 28} r="7" fill={i < 2 ? EMERALD : undefined} className={i < 2 ? undefined : BAR} />
          <rect x="102" y={62 + i * 28} width={72 - i * 8} height="8" rx="4" className={BAR_STRONG} />
        </g>
      ))}
      <circle cx="244" cy="74" r="18" fill={PINK} />
      <path d="M214 130a30 28 0 0 1 60 0z" fill={PINK_DARK} opacity="0.9" />
    </Frame>
  );
}

function StaffScene({ label }: { label: string }) {
  return (
    <Frame label={label}>
      <circle cx="160" cy="36" r="15" fill={PINK} />
      <rect x="92" y="62" width="136" height="82" rx="8" strokeWidth="2" className={SURFACE} />
      <rect x="102" y="72" width="116" height="62" rx="4" className="fill-pink-100 dark:fill-pink-950/60" />
      <circle cx="142" cy="103" r="18" fill="none" stroke={PINK} strokeWidth="5" strokeDasharray="70 113" strokeLinecap="round" transform="rotate(-90 142 103)" />
      <rect x="172" y="92" width="36" height="7" rx="3.5" className={BAR_STRONG} />
      <rect x="172" y="106" width="24" height="6" rx="3" className={BAR} />
      <rect x="72" y="144" width="176" height="9" rx="4.5" className={BAR_STRONG} />
    </Frame>
  );
}

const ROLE_SCENES = [AdminScene, SubAdminScene, StaffScene];

export function RoleArt({ index, label }: { index: number; label: string }) {
  const Scene = ROLE_SCENES[index];
  return Scene ? <Scene label={label} /> : null;
}

const STATUS_COLORS = [EMERALD, AMBER, ROSE, SKY];

export function StatusArt({ index, label }: { index: number; label: string }) {
  const color = STATUS_COLORS[index] ?? EMERALD;
  return (
    <svg viewBox="0 0 240 64" role="img" aria-label={label} className="block w-full h-auto" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="238" height="62" rx="14" strokeWidth="2" className="fill-slate-50 stroke-slate-200 dark:fill-slate-800/60 dark:stroke-slate-700" />
      <circle cx="30" cy="32" r="14" className="fill-pink-100 dark:fill-pink-950/70" />
      <circle cx="30" cy="28" r="5" fill={PINK} />
      <path d="M21 42a9 7 0 0 1 18 0z" fill={PINK} />
      <rect x="54" y="22" width="70" height="7" rx="3.5" className={BAR_STRONG} />
      <rect x="54" y="36" width="44" height="6" rx="3" className={BAR} />
      <rect x="150" y="20" width="76" height="24" rx="12" fill={color} />
      <rect x="164" y="29" width="48" height="6" rx="3" fill="#fff" opacity="0.95" />
    </svg>
  );
}
