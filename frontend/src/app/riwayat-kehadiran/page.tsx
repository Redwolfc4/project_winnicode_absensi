"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import ConfirmModal from "../../components/ui/ConfirmModal";
import DataTable from "../../components/ui/DataTable";
import DetailModal from "../../components/ui/DetailModal";
import Pagination from "../../components/ui/Pagination";
import SelectField from "../../components/ui/SelectField";
import TableBulkBar from "../../components/ui/TableBulkBar";
import TableFilterBar from "../../components/ui/TableFilterBar";
import { getDictionary } from "../../languages";
import DateRangePicker, { defaultLast30Range, type DateRange } from "../../components/ui/DateRangePicker";
import { apiFetch, fetchAttendance, fetchDepartments, useMeQuery } from "../../lib/api";
import { useServerTable } from "../../lib/useServerTable";
import { useSelection } from "../../lib/useSelection";
import { buildExportUrl, downloadExport } from "../../lib/exportDownload";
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
  const [range, setRange] = useState<DateRange>(() => defaultLast30Range());
  const table = useServerTable({
    key: "attendance",
    fetcher: fetchAttendance,
    total: (r) => r.total,
    initialFilters: { tanggal_from: range.start, tanggal_to: range.end },
  });
  const departmentsQuery = useQuery({
    queryKey: ["departments"],
    queryFn: fetchDepartments,
    enabled: (meQuery.data?.role ?? 3) !== 3,
    staleTime: 60_000,
  });
  const handleRangeChange = (r: DateRange) => {
    setRange(r);
    table.setFilter("tanggal_from", r.start);
    table.setFilter("tanggal_to", r.end);
  };
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const selection = useSelection(`${table.search}|${JSON.stringify(table.filters)}`);
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.attendance;
  const [deleting, setDeleting] = useState<AttendanceRecord | null>(null);
  const [detail, setDetail] = useState<AttendanceRecord | null>(null);

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/sign-in");
  }, [meQuery.isError, table.query.isError, router]);

  const editMutation = useMutation({
    mutationFn: (payload: UpdateAttendanceRequestDto) =>
      apiFetch("/api/riwayat-kehadiran/edit", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-timeline", "absen_magang"] });
    },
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

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch("/api/riwayat-kehadiran/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids }),
      }, ApiMessageDtoSchema),
    onSuccess: () => {
      setShowBulkConfirm(false);
      selection.clear();
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
    },
  });

  const handleBulkDelete = () => {
    if (selection.selectedKeys.size) setShowBulkConfirm(true);
  };

  const handleExport = (format: "csv" | "xlsx") => {
    downloadExport(
      buildExportUrl("/api/riwayat-kehadiran/export", format, selection.selectedKeys, {
        q: table.search || undefined,
        ...table.filters,
        ...(table.sortBy
          ? { sort_by: table.sortBy, sort_dir: table.sortDirection ?? "asc" }
          : {}),
      }),
    );
  };

  const user = meQuery.data || null;
  const statusLabels = t.status as Record<string, string>;
  const statusLabel = (s: number | string) => {
    const val = String(s);
    return statusLabels[val] ?? val;
  };

  const isStaff = user?.role !== 3;
  const rowActions = (r: AttendanceRecord) => [
    { label: dict.forms.detail, onClick: () => setDetail(r) },
    ...(isStaff
      ? [{ label: dict.common.delete, variant: "danger" as const, onClick: () => setDeleting(r) }]
      : []),
  ];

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
          <SelectField
            compact
            aria-label={`${t.statusAria} ${r.name}`}
            value={String(r.status)}
            onChange={(e) => editMutation.mutate({ id: r.id, status_hadir: Number(e.target.value) })}
          >
            {ATTENDANCE_STATUS_VALUES.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </SelectField>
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
              <ActionMenu label={dict.table.openActions} items={rowActions(r)} />
            ),
          },
        ]
      : []),
  ];

  return (
    <AppShell user={user} title={t.title}>
      <div className="mb-4">
        <DateRangePicker value={range} onChange={handleRangeChange} />
      </div>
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
                  key: "department",
                  icon: "department" as const,
                  label: dict.table.filterDepartment,
                  value: table.filters.department ?? "",
                  options: (departmentsQuery.data ?? []).map((v) => ({ value: v, label: v })),
                },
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
      <TableBulkBar
        selectedText={dict.common.selectedCount.replace("{count}", String(selection.count))}
        selectedCount={selection.count}
        exportCsvLabel={dict.dashboard.exportCsv}
        exportExcelLabel={dict.common.exportExcel}
        deleteLabel={isStaff ? dict.common.deleteSelected : undefined}
        onExport={handleExport}
        onDelete={isStaff ? handleBulkDelete : undefined}
        disabled={bulkDeleteMutation.isPending}
      />
      <DataTable
        columns={columns}
        data={table.data?.items ?? []}
        rowKey={(r) => r.id}
        selectable
        selectedKeys={selection.selectedKeys}
        onToggleRow={selection.toggle}
        onToggleAll={(checked) =>
          selection.toggleAll((table.data?.items ?? []).map((r) => r.id), checked)
        }
        selectAllLabel={dict.common.selectAllRows}
        selectRowLabel={dict.common.selectRow}
        loading={table.query.isFetching}
        sortBy={table.sortBy}
        sortDirection={table.sortDirection}
        onSort={table.toggleSort}
        onRowDoubleClick={(r) => setDetail(r)}
        rowContextMenu={rowActions}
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
      <DetailModal
        open={!!detail}
        title={detail ? `${dict.forms.detailAttendance} — ${detail.name}` : ""}
        entries={
          detail
            ? [
                { label: t.table.name, value: detail.name },
                { label: dict.forms.label.jobs, value: detail.jobTitle },
                { label: dict.forms.label.department, value: detail.department },
                { label: t.table.date, value: detail.date },
                { label: t.table.checkIn, value: detail.checkInTime },
                { label: t.table.checkOut, value: detail.checkOutTime },
                { label: t.table.status, value: statusLabel(detail.status) },
                { label: "Lokasi", value: detail.locationStatus },
                { label: "Jarak (m)", value: detail.distanceM != null ? Math.round(detail.distanceM) : "" },
                { label: "Akurasi GPS (m)", value: detail.accuracyM != null ? Math.round(detail.accuracyM) : "" },
                {
                  label: "Koordinat",
                  value:
                    detail.latitude != null && detail.longitude != null ? (
                      <a
                        href={`https://www.google.com/maps?q=${detail.latitude},${detail.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-600 underline"
                      >
                        {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                      </a>
                    ) : (
                      ""
                    ),
                },
                { label: "Verifikasi wajah", value: detail.faceVerified == null ? "" : detail.faceVerified ? "✔" : "✘" },
                { label: "Skor wajah", value: detail.faceScore != null ? detail.faceScore.toFixed(3) : "" },
                { label: dict.attendanceCapture.noteLabel, value: detail.checkoutNoteText ?? "" },
                {
                  label: "Foto",
                  value: detail.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={detail.photoUrl} alt={detail.name} className="max-h-48 rounded-xl object-cover" />
                  ) : (
                    ""
                  ),
                },
              ]
            : []
        }
        timeline={detail ? { entityType: "absen_magang", entityId: detail.id } : null}
        onClose={() => setDetail(null)}
      />
      <ConfirmModal
        open={!!deleting}
        message={dict.common.confirmDeleteNamed.replace(
          "{name}",
          deleting ? `${deleting.name} • ${deleting.date}` : "",
        )}
        loading={deleteMutation.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate({ id: deleting.id })}
      />
      <ConfirmModal
        open={showBulkConfirm}
        title={dict.common.deleteSelected}
        message={dict.common.bulkDeleteConfirm.replace("{count}", String(selection.count))}
        confirmLabel={dict.common.deleteSelected}
        loading={bulkDeleteMutation.isPending}
        onClose={() => setShowBulkConfirm(false)}
        onConfirm={() => bulkDeleteMutation.mutate([...selection.selectedKeys])}
      />
    </AppShell>
  );
}
