import type { ReactNode } from "react";
import type { FormHelperVariant } from "../../types/components/ui/FormHelper";

export type { FormHelperVariant };

const VARIANT_CLASS: Record<FormHelperVariant, string> = {
  note: "text-slate-500 dark:text-slate-400",
  invalid: "text-rose-600 dark:text-rose-400",
};

/**
 * Teks bantu di bawah control form. Varian `note` untuk hint/keterangan
 * (warna mengikuti tema) dan `invalid` untuk pesan error (merah, dibacakan
 * screen reader sebagai alert).
 */
export default function FormHelper({
  id,
  variant,
  className = "",
  children,
}: {
  id?: string;
  variant: FormHelperVariant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      id={id}
      role={variant === "invalid" ? "alert" : undefined}
      className={`mt-1.5 text-xs ${VARIANT_CLASS[variant]} ${className}`}
    >
      {children}
    </p>
  );
}
