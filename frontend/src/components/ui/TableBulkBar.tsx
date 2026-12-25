"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { ActionMenuItem } from "../../types/components/ui/table";
import { DropdownActionMenu } from "./ActionMenu";

interface TableBulkBarProps {
  /** Teks hitungan, mis. hasil `dict.common.selectedCount.replace("{count}", "3")`. */
  selectedText: string;
  selectedCount?: number;
  exportCsvLabel: string;
  exportExcelLabel: string;
  deleteLabel?: string;
  onExport: (format: "csv" | "xlsx") => void;
  onDelete?: () => void;
  disabled?: boolean;
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-[#fa1fa6]" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

/**
 * Bilah aksi massal di atas DataTable:
 * - hitungan baris terpilih,
 * - dropdown `Aksi Massal` (saat baris dipilih: ekspor data terpilih / hapus terpilih),
 * - dropdown `Ekspor` (buka lewat klik atau hover; otomatis mengekspor baris terpilih bila ada).
 */
export default function TableBulkBar({
  selectedText,
  selectedCount = 0,
  exportCsvLabel,
  exportExcelLabel,
  deleteLabel,
  onExport,
  onDelete,
  disabled = false,
}: TableBulkBarProps) {
  const dict = getDictionary(useLanguage());
  const exportLabel = dict.common.export;
  const bulkActionLabel = dict.common.bulkAction;

  const scopeSuffix = selectedCount > 0 ? ` (${selectedCount})` : "";
  const exportItems: ActionMenuItem[] = [
    { label: `${exportCsvLabel}${scopeSuffix}`, onClick: () => onExport("csv") },
    { label: `${exportExcelLabel}${scopeSuffix}`, onClick: () => onExport("xlsx") },
  ];

  const bulkItems: ActionMenuItem[] = [
    ...exportItems,
    ...(onDelete && deleteLabel && selectedCount > 0
      ? [{ label: `${deleteLabel} (${selectedCount})`, variant: "danger" as const, onClick: onDelete }]
      : []),
  ];

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span
        className={`text-sm transition ${
          selectedCount > 0
            ? "rounded-full bg-pink-50 px-2.5 py-0.5 font-semibold text-[#fa1fa6] dark:bg-pink-950/50 dark:text-pink-300"
            : "text-slate-500"
        }`}
      >
        {selectedText}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {selectedCount > 0 && (
          <DropdownActionMenu
            label={`${bulkActionLabel} (${selectedCount})`}
            items={bulkItems}
            disabled={disabled}
            className="border-pink-200 bg-pink-50/70 text-[#fa1fa6] hover:bg-pink-100/70 dark:border-pink-900/60 dark:bg-pink-950/30 dark:text-pink-300"
          />
        )}
        <DropdownActionMenu
          label={`${exportLabel}${scopeSuffix}`}
          items={exportItems}
          icon={<DownloadIcon />}
          disabled={disabled}
        />
      </div>
    </div>
  );
}
