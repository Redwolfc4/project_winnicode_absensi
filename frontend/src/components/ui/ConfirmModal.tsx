"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import BaseModal from "./BaseModal";

/** Dialog konfirmasi: reuse BaseModal, hanya beda judul, isi, dan tombol footer dinamis. */
export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  confirmVariant = "danger",
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` untuk hapus (merah, default), `primary` untuk aksi netral seperti keluar. */
  confirmVariant?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dict = getDictionary(useLanguage());
  return (
    <BaseModal
      id="confirm-modal"
      overlay
      open={open}
      onClose={onClose}
      title={title ?? dict.table.confirmDeleteTitle}
      closeLabel={dict.common.close}
      actions={[
        { label: cancelLabel ?? dict.common.cancel, variant: "secondary", onClick: onClose },
        {
          label: confirmLabel ?? dict.common.delete,
          variant: confirmVariant === "danger" ? "danger" : "primary",
          onClick: onConfirm,
          loading,
        },
      ]}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">{message ?? dict.table.confirmDeleteBody}</p>
    </BaseModal>
  );
}
