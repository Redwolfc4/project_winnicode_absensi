import type { ReactNode } from "react";
import type { ActivityEntityType } from "../../../models";

/** Atribut aksesibilitas yang dipasang pemanggil ke kontrol di dalam FormField. */
export interface FieldA11yProps {
  id: string;
  invalid: boolean;
  /** id catatan/error (`${id}-helper` dari FormField); undefined bila field tidak punya. */
  describedBy?: string;
}

export interface PeriodPickerProps extends FieldA11yProps {
  /** ISO yyyy-mm-dd; "" = belum dipilih. */
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
  name: string;
}

export interface LinkOrUploadFieldProps extends FieldA11yProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
}

export interface DetailEntry {
  label: string;
  value: ReactNode;
}

export interface DetailModalProps {
  open: boolean;
  title: string;
  entries: DetailEntry[];
  timeline?: { entityType: ActivityEntityType; entityId: string } | null;
  onClose: () => void;
}
