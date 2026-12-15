"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import ConfirmModal from "../../components/ui/ConfirmModal";
import DataTable from "../../components/ui/DataTable";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import { getDictionary } from "../../languages";
import { apiFetch, fetchAttendance, useMeQuery } from "../../lib/api";
import { useServerTable } from "../../lib/useServerTable";
import type { AttendanceRecord } from "../../models";
import type { DataTableColumn } from "../../types/components/ui/table";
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
  const table = useServerTable({
    key: "attendance",
    fetcher: fetchAttendance,
    total: (r) => r.total,
  });
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.attendance;
  const [deleting, setDeleting] = useState<AttendanceRecord | null>(null);

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/sign-in");
  }, [meQuery.isError, table.query.isError, router]);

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
    onSuccess: () => {
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
    },
  });

  const user = meQuery.data || null;
  const statusLabels = t.status as Record<string, string>;
  const statusLabel = (s: number | string) => {
    const val = String(s);
    return statusLabels[val] ?? val;
  };

  const isStaff = user?.role !== 3;
  const columns: DataTableColumn<AttendanceRecord>[] = [
    { key: "name", label: t.table.name, sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "date", label: t.table.date, sortable: true, render: (r) => r.date },
    { key: "check_in", label: t.table.checkIn, sortable: true, render: (r) => r.checkInTime || "-" },
    { key: "check_out", label: t.table.checkOut, sortable: true, render: (r) => r.checkOutTime || "-" },
    {
      key: "status",
      label: t.table.status,
      sortable: true,
      render: (r) =>
        isStaff ? (
          <select
            aria-label={`${t.statusAria} ${r.name}`}
            value={String(r.status)}
            onChange={(e) => editMutation.mutate({ id: r.id, status_hadir: Number(e.target.value) })}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            {ATTENDANCE_STATUS_VALUES.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </select>
        ) : (
          statusLabel(r.status)
        ),
    },
    ...(isStaff
      ? [
          {
            key: "action",
            label: t.table.action,
            render: (r: AttendanceRecord) => (
              <ActionMenu
                label={dict.table.openActions}
                items={[{ label: dict.common.delete, variant: "danger", onClick: () => setDeleting(r) }]}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <AppShell user={user} title={t.title}>
      <TableFilterBar
        search={table.search}
        onSearchChange={table.setSearch}
        filters={[
          {
            key: "status",
            icon: "status",
            label: t.table.status,
            value: table.filters.status ?? "",
            options: ATTENDANCE_STATUS_VALUES.map((v) => ({ value: String(v), label: statusLabels[v] ?? String(v) })),
          },
          ...(isStaff
            ? [
                {
                  key: "jobs",
                  icon: "role" as const,
                  label: dict.table.filterRole,
                  value: table.filters.jobs ?? "",
                  options: ["Magang", "Karyawan"].map((v) => ({ value: v, label: v })),
                },
              ]
            : []),
        ]}
        onFilterChange={table.setFilter}
      />
      <DataTable
        columns={columns}
        data={table.data?.items ?? []}
        rowKey={(r) => r.id}
        loading={table.query.isFetching}
        sortBy={table.sortBy}
        sortDirection={table.sortDirection}
        onSort={table.toggleSort}
        emptyText={t.empty}
        loadingText={dict.table.loading}
      />
      <Pagination
        page={table.page}
        perPage={table.perPage}
        total={table.totalRows}
        onPageChange={table.setPage}
        onPerPageChange={table.setPerPage}
      />
      <ConfirmModal
        open={!!deleting}
        message={t.confirmDelete}
        loading={deleteMutation.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate({ id: deleting.id })}
      />
    </AppShell>
  );
}
