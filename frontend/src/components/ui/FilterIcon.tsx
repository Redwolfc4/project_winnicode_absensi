import type { FilterIconName } from "../../types/components/ui/table";

const PATHS: Record<FilterIconName, React.ReactNode> = {
  lines: <path d="M3 6h18M6 12h12M10 18h4" />,
  status: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  role: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4.5-6 8-6s8 2 8 6" />
    </>
  ),
  department: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4" />
    </>
  ),
};

/** Ikon dropdown filter; dipilih per kolom lewat `FilterConfig.icon`. */
export default function FilterIcon({ name = "lines", className = "h-4 w-4" }: { name?: FilterIconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
