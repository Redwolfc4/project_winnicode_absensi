export interface TableBulkBarProps {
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

