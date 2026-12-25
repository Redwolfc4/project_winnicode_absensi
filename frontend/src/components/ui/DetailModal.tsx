"use client";

import { getDictionary } from "../../languages";
import { useLanguage } from "../../lib/useLanguage";
import type { DetailModalProps } from "../../types/components/ui/form";
import ActivityTimeline from "./ActivityTimeline";
import BaseModal from "./BaseModal";

/** Detail satu baris, read-only (label-nilai) + timeline journey opsional. */
export default function DetailModal({ open, title, entries, timeline, onClose }: DetailModalProps) {
  const dict = getDictionary(useLanguage());
  return (
    <BaseModal
      id="detail-modal"
      overlay
      open={open}
      onClose={onClose}
      title={title}
      closeLabel={dict.common.close}
      actions={[{ label: dict.common.close, variant: "secondary", onClick: onClose }]}
    >
      <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
        {entries.map((e) => (
          <div key={e.label} className="grid grid-cols-3 gap-3 py-2">
            <dt className="text-slate-500">{e.label}</dt>
            <dd className="col-span-2 break-words font-medium">{e.value === "" || e.value == null ? "-" : e.value}</dd>
          </div>
        ))}
      </dl>
      {timeline && (
        <ActivityTimeline
          entityType={timeline.entityType}
          entityId={timeline.entityId}
          enabled={open}
        />
      )}
    </BaseModal>
  );
}
