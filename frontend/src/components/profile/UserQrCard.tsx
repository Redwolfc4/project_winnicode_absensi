"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { buildUserQrPayload } from "../../lib/watermark";
import type { UserQrCardProps } from "../../types/components/profile/UserQrCard";

export default function UserQrCard({ userId, userName, nip }: UserQrCardProps) {
  const [dataUrl, setDataUrl] = useState("");
  const payload = buildUserQrPayload(userId, nip);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [payload]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `qr-${nip || userId}.png`;
    link.click();
  };

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt={`QR ${userName}`} className="h-full w-full object-contain" />
          ) : (
            <span className="text-[11px] text-slate-400">QR...</span>
          )}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Kartu QR &amp; NIP Pegawai
          </p>
          <p className="text-base font-bold text-slate-900 dark:text-slate-100">
            {nip || "—"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ID: {userId}
          </p>
        </div>
      </div>
      {dataUrl && (
        <button
          type="button"
          onClick={handleDownload}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Unduh QR
        </button>
      )}
    </div>
  );
}

