"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useAttendanceQuery, useMeQuery } from "../../lib/api";
import { ATTENDANCE_STATUS_VALUES } from "../../data";
import { useLanguage } from "../../lib/useLanguage";
import { ApiMessageDtoSchema } from "../../dto/common";
import {
  type DeleteAttendanceRequestDto,
  type UpdateAttendanceRequestDto,
} from "../../dto/attendance";

export default function RiwayatKehadiranPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const attendanceQuery = useAttendanceQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.attendance;
  const [filterDate, setFilterDate] = useState("");

  useEffect(() => {
    if (meQuery.isError || attendanceQuery.isError) router.push("/sign-in");
  }, [meQuery.isError, attendanceQuery.isError, router]);

  const editMutation = useMutation({
    mutationFn: (payload: UpdateAttendanceRequestDto) =>
      apiFetch("/api/riwayat-kehadiran/edit", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["attendance"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (payload: DeleteAttendanceRequestDto) =>
      apiFetch("/api/riwayat-kehadiran/delete", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["attendance"] }),
  });

  const user = meQuery.data || null;
  const items = attendanceQuery.data || [];
  const filtered = filterDate
    ? items.filter((i) => i.date.toLowerCase().includes(filterDate.toLowerCase()))
    : items;

  const statusLabels = t.status as Record<string, string>;
  const statusLabel = (s: number | string) => {
    const val = String(s);
    return statusLabels[val] ?? val;
  };

  return (
    <AppShell user={user} title={t.title}>
      <div className="mb-4 flex items-center gap-3">
        <input
          type="text"
          value={filterDate}
          onChange={(e) => setFilterDate(e.target.value)}
          placeholder={t.filterPlaceholder}
          aria-label={t.filterAria}
          className="w-full max-w-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm"
        />
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">{t.table.name}</th>
              <th className="px-4 py-3">{t.table.date}</th>
              <th className="px-4 py-3">{t.table.checkIn}</th>
              <th className="px-4 py-3">{t.table.checkOut}</th>
              <th className="px-4 py-3">{t.table.status}</th>
              {user?.role !== 3 && <th className="px-4 py-3">{t.table.action}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium">{r.name}</td>
                <td className="px-4 py-3">{r.date}</td>
                <td className="px-4 py-3">{r.checkInTime || "-"}</td>
                <td className="px-4 py-3">{r.checkOutTime || "-"}</td>
                <td className="px-4 py-3">
                  {user?.role !== 3 ? (
                    <select
                      aria-label={`${t.statusAria} ${r.name}`}
                      value={String(r.status)}
                      onChange={(e) =>
                        editMutation.mutate({ id: r.id, status_hadir: Number(e.target.value) })
                      }
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                    >
                      {ATTENDANCE_STATUS_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {statusLabels[value]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    statusLabel(r.status)
                  )}
                </td>
                {user?.role !== 3 && (
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(t.confirmDelete)) deleteMutation.mutate({ id: r.id });
                      }}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      {dict.common.delete}
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  {t.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
