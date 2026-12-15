"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AdminCharts from "../../components/dashboard/AdminCharts";
import DataTable from "../../components/ui/DataTable";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import DateRangePicker, { defaultLast30Range, type DateRange } from "../../components/ui/DateRangePicker";
import type { DataTableColumn } from "../../types/components/ui/table";
import AttendanceCapture, {
  type AttendanceCaptureResult,
} from "../../components/attendance/AttendanceCapture";
import { getDictionary } from "../../languages";
import { apiFetch, fetchDashboard } from "../../lib/api";
import { useServerTable } from "../../lib/useServerTable";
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
  const { data } = table;
  const filters = useUserFilters(table.filters, ["Magang", "Karyawan"]);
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

  const [msg, setMsg] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"Masuk" | "Keluar" | null>(null);
  const faceRequired = process.env.NEXT_PUBLIC_FACE_REQUIRED === "true";

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const invalidateDashboard = () =>
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });

  const absenMutation = useMutation({
    mutationFn: async (payload: FormData) =>
      fromApiMessage(
        await apiFetch("/api/dashboard/absen", {
          method: "POST",
          body: payload,
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message || t.success);
      setPendingAction(null);
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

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

  const columns: DataTableColumn<User>[] = [
    { key: "name", label: t.table.name, sortable: true, render: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", label: t.table.email, sortable: true, render: (u) => <span className="text-slate-500">{u.email}</span> },
    { key: "jobs", label: t.table.jobsDept, sortable: true, render: (u) => `${u.jobTitle} · ${u.department || "-"}` },
    { key: "present", label: t.table.present, sortable: true, render: (u) => u.attendance.present },
    { key: "late", label: t.table.late, sortable: true, render: (u) => u.attendance.late },
    { key: "absent", label: t.table.absent, sortable: true, render: (u) => u.attendance.absent },
  ];

  const headerActions =
    user && user.role !== 3 ? (
      <>
        <a
          href="/api/dashboard/export/csv"
          className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          {t.exportCsv}
        </a>
      </>
    ) : null;

  return (
    <AppShell user={user} title={t.title} actions={headerActions}>
      {msg && (
        <div
          role="status"
          className="mb-5 rounded-2xl bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-800 px-4 py-3 text-sm text-[#fa1fa6]"
        >
          {msg}
        </div>
      )}

      {user?.role === 3 ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: t.stats.present, val: user.attendance.present, color: "text-emerald-600" },
              { label: t.stats.late, val: user.attendance.late, color: "text-amber-600" },
              { label: t.stats.absent, val: user.attendance.absent, color: "text-rose-600" },
              { label: t.stats.leave, val: user.attendance.leave, color: "text-sky-600" },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5"
              >
                <p className="text-xs font-medium text-slate-500">{s.label}</p>
                <p className={`text-3xl font-bold mt-1 ${s.color}`}>{s.val}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <h2 className="font-bold text-lg mb-2">{t.recordTitle}</h2>
            <p className="text-sm text-slate-500 mb-5">
              {t.workHours}: {user.workStartTime || "08.00"} –{" "}
              {user.workEndTime || "17.00"} WIB
            </p>
            {faceRequired && !user.faceEnrolled && (
              <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                {t.faceNotEnrolled}{" "}
                <Link href="/my-profiles" className="font-semibold underline">
                  {dict.profile.faceTitle}
                </Link>
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={data?.todayStatus?.hasCheckedIn || absenMutation.isPending}
                onClick={() => setPendingAction("Masuk")}
                className="rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold transition"
              >
                {data?.todayStatus?.hasCheckedIn ? t.alreadyCheckIn : t.checkIn}
              </button>
              <button
                type="button"
                disabled={
                  !data?.todayStatus?.hasCheckedIn ||
                  data?.todayStatus?.hasCheckedOut ||
                  absenMutation.isPending
                }
                onClick={() => setPendingAction("Keluar")}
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
          <DataTable
            columns={columns}
            data={data?.interns ?? []}
            rowKey={(u) => u.id}
            loading={table.query.isFetching}
            sortBy={table.sortBy}
            sortDirection={table.sortDirection}
            onSort={table.toggleSort}
            emptyText={dict.table.empty}
            loadingText={dict.table.loading}
          />
          <Pagination
            page={table.page}
            perPage={table.perPage}
            total={table.totalRows}
            onPageChange={table.setPage}
            onPerPageChange={table.setPerPage}
          />

        </div>
      )}
      {pendingAction && (
        <AttendanceCapture
          title={pendingAction === "Masuk" ? t.checkIn : t.checkOut}
          submitLabel={pendingAction === "Masuk" ? t.checkIn : t.checkOut}
          faceRequired={faceRequired}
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
          }}
          cancelLabel={dict.common.cancel}
          onClose={() => setPendingAction(null)}
          onCapture={handleCapture}
        />
      )}
    </AppShell>
  );
}
