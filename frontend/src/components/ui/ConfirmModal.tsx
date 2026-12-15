"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import BaseModal from "./BaseModal";

/** Dialog konfirmasi (mis. hapus): reuse BaseModal, hanya beda judul, isi, dan tombol. */
export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title?: string;
  message?: string;
  confirmLabel?: string;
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
        { label: dict.common.cancel, variant: "secondary", onClick: onClose },
        { label: confirmLabel ?? dict.common.delete, variant: "danger", onClick: onConfirm, loading },
      ]}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">{message ?? dict.table.confirmDeleteBody}</p>
    </BaseModal>
  );
}
