"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AdminCharts from "../../components/dashboard/AdminCharts";
import StatCard, { type StatKind } from "../../components/dashboard/StatCard";
import ActionMenu, { DropdownActionMenu } from "../../components/ui/ActionMenu";
import DataTable from "../../components/ui/DataTable";
import DetailModal from "../../components/ui/DetailModal";
import TableFilterBar from "../../components/ui/TableFilterBar";
import DateRangePicker, { defaultLast30Range, type DateRange } from "../../components/ui/DateRangePicker";
import type { DataTableColumn } from "../../types/components/ui/table";
import AttendanceCapture, {
  type AttendanceCaptureResult,
} from "../../components/attendance/AttendanceCapture";
import ConfirmModal from "../../components/ui/ConfirmModal";
import { getDictionary } from "../../languages";
import { apiFetch, fetchDashboard } from "../../lib/api";
import { useServerTable } from "../../lib/useServerTable";
import { useSelection } from "../../lib/useSelection";
import { buildExportUrl, downloadExport } from "../../lib/exportDownload";
import TableBulkBar from "../../components/ui/TableBulkBar";
import { useUserFilters } from "../../lib/useUserFilters";
import { useLanguage } from "../../lib/useLanguage";
import type { User } from "../../models";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.dashboard;
  const [range, setRange] = useState<DateRange>(() => defaultLast30Range());
  const table = useServerTable({
    key: "dashboard",
    fetcher: fetchDashboard,
    total: (r) => r.total ?? 0,
    initialFilters: { start: range.start, end: range.end },
  });
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const selection = useSelection(`${table.search}|${JSON.stringify(table.filters)}`);
  const { data } = table;
  const filters = useUserFilters(table.filters, ["Magang", "Karyawan"], data?.user?.role === 1 || data?.user?.role === 2);
  const handleRangeChange = (r: DateRange) => {
    setRange(r);
    table.setFilter("start", r.start);
    table.setFilter("end", r.end);
  };
  const statsParams = {
    start: range.start,
    end: range.end,
    q: table.search,
    jobs: table.filters.jobs ?? "",
    department: table.filters.department ?? "",
  };
  const isLoading = table.query.isLoading;
  const isError = table.query.isError;

  const [detail, setDetail] = useState<User | null>(null);
  const [pendingAction, setPendingAction] = useState<"Masuk" | "Keluar" | null>(null);

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const invalidateDashboard = () => {
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["activity-timeline"] });
  };

  const absenMutation = useMutation({
    mutationFn: async (payload: FormData) =>
      fromApiMessage(
        await apiFetch("/api/dashboard/absen", {
          method: "POST",
          body: payload,
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setPendingAction(null);
      void invalidateDashboard();
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) =>
      fromApiMessage(
        await apiFetch("/api/dashboard/admin/bulk-delete", {
          method: "POST",
          body: JSON.stringify({ ids }),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setShowBulkConfirm(false);
      selection.clear();
      void invalidateDashboard();
    },
  });

  const handleBulkDelete = () => {
    if (selection.selectedKeys.size) setShowBulkConfirm(true);
  };

  const handleExport = (format: "csv" | "xlsx") => {
    downloadExport(
      buildExportUrl("/api/dashboard/export", format, selection.selectedKeys, {
        q: table.search || undefined,
        ...table.filters,
        ...(table.sortBy
          ? { sort_by: table.sortBy, sort_dir: table.sortDirection ?? "asc" }
          : {}),
      }),
    );
  };

  const handleCapture = (result: AttendanceCaptureResult) => {
    if (!user || !pendingAction) return;
    const formData = new FormData();
    formData.append("user_id", user.id);
    formData.append("status_hadir", "1");
    formData.append("action", pendingAction);
    if (result.geo) {
      formData.append("latitude", String(result.geo.latitude));
      formData.append("longitude", String(result.geo.longitude));
      formData.append("accuracy_m", String(result.geo.accuracy));
    }
    if (result.descriptor) formData.append("descriptor", JSON.stringify(result.descriptor));
    if (result.photo) formData.append("photo", result.photo);
    absenMutation.mutate(formData);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        {t.loading}
      </div>
    );
  }

  const user = data?.user || null;
  const rowActions = (u: User) => [{ label: dict.forms.detail, onClick: () => setDetail(u) }];

  const columns: DataTableColumn<User>[] = [
    { key: "name", label: t.table.name, sortable: true, render: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", label: t.table.email, sortable: true, render: (u) => <span className="text-slate-500">{u.email}</span> },
    { key: "jobs", label: t.table.jobsDept, sortable: true, render: (u) => `${u.jobTitle} · ${u.department || "-"}` },
    { key: "present", label: t.table.present, sortable: true, render: (u) => u.attendance.present },
    { key: "late", label: t.table.late, sortable: true, render: (u) => u.attendance.late },
    { key: "absent", label: t.table.absent, sortable: true, render: (u) => u.attendance.absent },
    {
      key: "action",
      label: dict.table.actions,
      render: (u) => <ActionMenu label={dict.table.openActions} items={rowActions(u)} />,
    },
  ];

  const headerActions =
    user && user.role !== 3 ? (
      <DropdownActionMenu
        label={selection.count > 0 ? `${dict.common.export} (${selection.count})` : dict.common.export}
        items={[
          { label: selection.count > 0 ? `${t.exportCsv} (${selection.count})` : t.exportCsv, onClick: () => handleExport("csv") },
          { label: selection.count > 0 ? `${dict.common.exportExcel} (${selection.count})` : dict.common.exportExcel, onClick: () => handleExport("xlsx") },
        ]}
      />
    ) : null;

  return (
    <AppShell user={user} title={t.title} actions={headerActions}>

      {user?.role === 3 ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {(
              [
                { kind: "present" as StatKind, label: t.stats.present, val: user.attendance.present },
                { kind: "late" as StatKind, label: t.stats.late, val: user.attendance.late },
                { kind: "absent" as StatKind, label: t.stats.absent, val: user.attendance.absent },
                { kind: "leave" as StatKind, label: t.stats.leave, val: user.attendance.leave },
              ] as const
            ).map((s) => (
              <StatCard key={s.label} kind={s.kind} label={s.label} value={s.val} />
            ))}
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <h2 className="font-bold text-lg mb-2">{t.recordTitle}</h2>
            <p className="text-sm text-slate-500 mb-5">
              {t.workHours}: {user.workStartTime || "08.00"} –{" "}
              {user.workEndTime || "17.00"} WIB
            </p>
            {data?.todayStatus?.hasCheckedIn && data.todayStatus.latest?.checkInTime ? (
              <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">
                {t.checkIn}: <strong>{data.todayStatus.latest.checkInTime} WIB</strong>
                {data.todayStatus.latest.checkOutTime
                  ? <>
                      {" · "}
                      {t.checkOut}: <strong>{data.todayStatus.latest.checkOutTime} WIB</strong>
                    </>
                  : null}
              </p>
            ) : null}
            {!user.faceEnrolled && (
              <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                {t.faceNotEnrolled}{" "}
                <Link href="/my-profiles" className="font-semibold underline">
                  {dict.profile.faceTitle}
                </Link>
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={!user.faceEnrolled || data?.todayStatus?.hasCheckedIn || absenMutation.isPending}
                onClick={() => {
                  if (!user.faceEnrolled) return;
                  absenMutation.reset();
                  setPendingAction("Masuk");
                }}
                className="rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold transition"
              >
                {data?.todayStatus?.hasCheckedIn ? t.alreadyCheckIn : t.checkIn}
              </button>
              <button
                type="button"
                disabled={
                  !user.faceEnrolled ||
                  !data?.todayStatus?.hasCheckedIn ||
                  data?.todayStatus?.hasCheckedOut ||
                  absenMutation.isPending
                }
                onClick={() => {
                  if (!user.faceEnrolled) return;
                  absenMutation.reset();
                  setPendingAction("Keluar");
                }}
                className="rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold transition"
              >
                {data?.todayStatus?.hasCheckedOut ? t.alreadyCheckOut : t.checkOut}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 [&>div:last-child]:mb-0">
            <DateRangePicker value={range} onChange={handleRangeChange} />
            <div className="mt-3">
              <TableFilterBar
                search={table.search}
                onSearchChange={table.setSearch}
                filters={filters}
                onFilterChange={table.setFilter}
              />
            </div>
          </div>
          <AdminCharts params={statsParams} onChange={() => void invalidateDashboard()} />
          <p className="text-sm text-slate-500">
            {t.totalEmployees}: <strong>{table.totalRows}</strong>
          </p>
          <TableBulkBar
            selectedText={dict.common.selectedCount.replace("{count}", String(selection.count))}
            selectedCount={selection.count}
            exportCsvLabel={dict.dashboard.exportCsv}
            exportExcelLabel={dict.common.exportExcel}
            deleteLabel={dict.common.deleteSelected}
            onExport={handleExport}
            onDelete={handleBulkDelete}
            disabled={bulkDeleteMutation.isPending}
          />
          <DataTable
            columns={columns}
            data={data?.interns ?? []}
            rowKey={(u) => u.id}
            selectable
            selectedKeys={selection.selectedKeys}
            onToggleRow={selection.toggle}
            onToggleAll={(checked) =>
              selection.toggleAll((data?.interns ?? []).map((u) => u.id), checked)
            }
            selectAllLabel={dict.common.selectAllRows}
            selectRowLabel={dict.common.selectRow}
            loading={table.query.isFetching}
            sortBy={table.sortBy}
            sortDirection={table.sortDirection}
            onSort={table.toggleSort}
            onRowDoubleClick={(u) => setDetail(u)}
            rowContextMenu={rowActions}
            limit={3}
            heightMode="normal"
            emptyText={dict.table.empty}
            loadingText={dict.table.loading}
          />

        </div>
      )}
      {pendingAction && (
        <AttendanceCapture
          title={pendingAction === "Masuk" ? t.checkIn : t.checkOut}
          autoSubmitSeconds={3}
          faceRequired
          faceEnrolled={Boolean(user?.faceEnrolled)}
          livenessCheck
          failed={absenMutation.isError}
          withPhoto
          withGeo
          labels={{
            camera: dict.attendanceCapture.camera,
            faceDetected: dict.attendanceCapture.faceDetected,
            faceNotDetected: dict.attendanceCapture.faceNotDetected,
            locating: dict.attendanceCapture.locating,
            geoDenied: dict.attendanceCapture.geoDenied,
            geoAccuracyPrefix: dict.attendanceCapture.geoAccuracyPrefix,
            grantCamera: dict.attendanceCapture.grantCamera,
            loadingModel: dict.attendanceCapture.loadingModel,
            autoCountdown: dict.attendanceCapture.autoCountdown,
            submitting: dict.attendanceCapture.submitting,
            turnLeft: dict.attendanceCapture.turnLeft,
            turnRight: dict.attendanceCapture.turnRight,
            lookCenter: dict.attendanceCapture.lookCenter,
            livenessPassed: dict.attendanceCapture.livenessPassed,
            retryFailed: dict.attendanceCapture.retryFailed,
            moveIntoArea: dict.attendanceCapture.moveIntoArea,
            moveCloser: dict.attendanceCapture.moveCloser,
            notEnrolled: t.faceNotEnrolled,
          }}
          cancelLabel={dict.common.cancel}
          closeLabel={dict.common.close}
          onClose={() => setPendingAction(null)}
          onCapture={handleCapture}
        />
      )}
      <DetailModal
        open={!!detail}
        title={detail ? `${dict.forms.detailUser} — ${detail.name}` : ""}
        entries={
          detail
            ? [
                { label: t.table.name, value: detail.name },
                { label: t.table.email, value: detail.email },
                { label: dict.forms.label.jobs, value: detail.jobTitle },
                { label: dict.forms.label.department, value: detail.department },
                { label: dict.forms.label.period, value: [detail.startDate, detail.endDate].filter(Boolean).join(" – ") },
                { label: t.table.present, value: detail.attendance.present },
                { label: t.table.late, value: detail.attendance.late },
                { label: t.table.absent, value: detail.attendance.absent },
              ]
            : []
        }
        timeline={detail ? { entityType: "users", entityId: detail.id } : null}
        onClose={() => setDetail(null)}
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
