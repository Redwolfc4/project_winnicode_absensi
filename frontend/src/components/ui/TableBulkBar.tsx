"use client";

interface TableBulkBarProps {
  /** Teks hitungan, mis. hasil `dict.common.selectedCount.replace("{count}", "3")`. */
  selectedText: string;
  exportCsvLabel: string;
  exportExcelLabel: string;
  deleteLabel?: string;
  onExport: (format: "csv" | "xlsx") => void;
  onDelete?: () => void;
  disabled?: boolean;
}

/** Bilah aksi massal di atas DataTable: hitungan terpilih + Export CSV/Excel + Hapus terpilih (opsional). */
export default function TableBulkBar({
  selectedText,
  exportCsvLabel,
  exportExcelLabel,
  deleteLabel,
  onExport,
  onDelete,
  disabled = false,
}: TableBulkBarProps) {
  const buttonClass =
    "rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800";
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-500">{selectedText}</span>
      <div className="ml-auto flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onExport("csv")}
          className={buttonClass}
        >
          {exportCsvLabel}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onExport("xlsx")}
          className={buttonClass}
        >
          {exportExcelLabel}
        </button>
        {onDelete && deleteLabel && (
          <button
            type="button"
            disabled={disabled}
            onClick={onDelete}
            className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 disabled:opacity-40 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/60"
          >
            {deleteLabel}
          </button>
        )}
      </div>
    </div>
  );
}
