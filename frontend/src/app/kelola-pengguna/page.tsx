"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import ConfirmModal from "../../components/ui/ConfirmModal";
import DetailModal from "../../components/ui/DetailModal";
import UserFormModal, { type UserFormValues } from "../../components/users/UserFormModal";
import DataTable from "../../components/ui/DataTable";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import TableBulkBar from "../../components/ui/TableBulkBar";
import { getDictionary } from "../../languages";
import { apiFetch, fetchDashboard, fetchDepartments, useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { useServerTable } from "../../lib/useServerTable";
import { useSelection } from "../../lib/useSelection";
import { buildExportUrl, downloadExport } from "../../lib/exportDownload";
import { useUserFilters } from "../../lib/useUserFilters";
import type { User } from "../../models";
import type { DataTableColumn } from "../../types/components/ui/table";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  type AdminAddUserRequestDto,
  toAdminAddUserRequest,
  toAdminEditUserRequest,
} from "../../dto/dashboard";

const STAFF_JOBS = ["Magang", "Karyawan"];
/** Superuser mengelola semua tingkatan; Sub Admin hanya peserta (Magang/Karyawan). */
const ALL_JOBS = ["Admin", "Sub Admin", ...STAFF_JOBS];

export default function KelolaPenggunaPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const table = useServerTable({
    key: "users",
    // scope=all hanya berlaku untuk Superuser; server menolak memperluas untuk role lain.
    fetcher: (qs) => fetchDashboard(`${qs}&scope=all`),
    total: (r) => r.total ?? 0,
    defaultSort: { sortBy: "name", direction: "asc" },
  });
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const selection = useSelection(`${table.search}|${JSON.stringify(table.filters)}`);
  const me = meQuery.data;
  const jobOptions = me?.role === 1 ? ALL_JOBS : STAFF_JOBS;
  const filters = useUserFilters(table.filters, jobOptions);
  const departmentsQuery = useQuery({
    queryKey: ["departments"],
    queryFn: fetchDepartments,
    staleTime: 60_000,
  });
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.dashboard;

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [detail, setDetail] = useState<User | null>(null);

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/dashboard");
  }, [meQuery.isError, table.query.isError, router]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["departments"] });
    void queryClient.invalidateQueries({ queryKey: ["activity-timeline", "users"] });
  };
  const post = async (path: string, body?: unknown) =>
    fromApiMessage(
      await apiFetch(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }, ApiMessageDtoSchema),
    );

  const addMutation = useMutation({
    mutationFn: (payload: AdminAddUserRequestDto) => post("/api/dashboard/admin/add", payload),
    onSuccess: () => {
      setShowAdd(false);
      refresh();
    },
  });
  const editMutation = useMutation({
    mutationFn: (u: User) => post("/api/dashboard/admin/edit", toAdminEditUserRequest(u)),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => post(`/api/dashboard/admin/delete/${id}`),
    onSuccess: () => {
      setDeleting(null);
      refresh();
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => post("/api/dashboard/admin/bulk-delete", { ids }),
    onSuccess: () => {
      setShowBulkConfirm(false);
      selection.clear();
      refresh();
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
        scope: "all",
        ...(table.sortBy
          ? { sort_by: table.sortBy, sort_dir: table.sortDirection ?? "asc" }
          : {}),
      }),
    );
  };

  const handleAdd = (v: UserFormValues) => addMutation.mutate(toAdminAddUserRequest(v));
  const handleEdit = (v: UserFormValues) => {
    if (editing)
      editMutation.mutate({
        ...editing,
        name: v.name,
        department: v.department,
        jobTitle: v.jobTitle,
        startDate: v.startDate,
        endDate: v.endDate,
        nik: v.nik,
        phone: v.phone,
        address: v.address,
        school: v.school,
        workStartTime: v.workStartTime,
        workEndTime: v.workEndTime,
      });
  };

  const rowActions = (u: User) => [
    { label: dict.forms.detail, onClick: () => setDetail(u) },
    // Tidak boleh mengubah/menghapus akun bertingkat lebih tinggi dari diri sendiri.
    ...(me && u.role >= me.role
      ? [
          { label: dict.common.edit, onClick: () => setEditing(u) },
          ...(u.id !== me.id
            ? [{ label: dict.common.delete, variant: "danger" as const, onClick: () => setDeleting(u) }]
            : []),
        ]
      : []),
  ];

  const columns: DataTableColumn<User>[] = [
    { key: "name", label: t.table.name, sortable: true, render: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", label: t.table.email, sortable: true, render: (u) => <span className="text-slate-500">{u.email}</span> },
    { key: "jobs", label: t.table.jobsDept, sortable: true, render: (u) => `${u.jobTitle} · ${u.department || "-"}` },
    { key: "present", label: t.table.present, sortable: true, render: (u) => u.attendance.present },
    { key: "late", label: t.table.late, sortable: true, render: (u) => u.attendance.late },
    { key: "absent", label: t.table.absent, sortable: true, render: (u) => u.attendance.absent },
    { key: "leave", label: t.stats.leave, sortable: true, render: (u) => u.attendance.leave },
    {
      key: "action",
      label: t.table.action,
      render: (u) => <ActionMenu label={dict.table.openActions} items={rowActions(u)} />,
    },
  ];

  const addButton = (
    <button
      type="button"
      onClick={() => setShowAdd(true)}
      className="rounded-xl bg-[#ff66c4] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#fa1fa6]"
    >
      {t.addAccount}
    </button>
  );

  return (
    <AppShell user={meQuery.data || null} title={dict.nav.manageUsers} actions={addButton}>
      <TableFilterBar
        search={table.search}
        onSearchChange={table.setSearch}
        filters={filters}
        onFilterChange={table.setFilter}
      />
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
        data={table.data?.interns ?? []}
        rowKey={(u) => u.id}
        selectable
        selectedKeys={selection.selectedKeys}
        onToggleRow={selection.toggle}
        onToggleAll={(checked) =>
          selection.toggleAll((table.data?.interns ?? []).map((u) => u.id), checked)
        }
        selectAllLabel={dict.common.selectAllRows}
        selectRowLabel={dict.common.selectRow}
        loading={table.query.isFetching}
        sortBy={table.sortBy}
        sortDirection={table.sortDirection}
        onSort={table.toggleSort}
        onRowDoubleClick={(u) => setDetail(u)}
        rowContextMenu={rowActions}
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

      {/* key = remount saat dibuka, supaya form selalu mulai dari data awal yang benar */}
      <UserFormModal
        key={showAdd ? "add-open" : "add-closed"}
        open={showAdd}
        mode="add"
        initial={null}
        jobOptions={jobOptions}
        departments={departmentsQuery.data}
        loading={addMutation.isPending}
        onSubmit={handleAdd}
        onClose={() => setShowAdd(false)}
      />
      <UserFormModal
        key={editing?.id ?? "edit-closed"}
        open={!!editing}
        mode="edit"
        initial={editing}
        jobOptions={jobOptions}
        departments={departmentsQuery.data}
        loading={editMutation.isPending}
        onSubmit={handleEdit}
        onClose={() => setEditing(null)}
      />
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
                { label: t.workHours, value: [detail.workStartTime, detail.workEndTime].filter(Boolean).join(" – ") },
                { label: dict.profile.faceTitle, value: detail.faceEnrolled ? "✔" : "—" },
                { label: "NIK", value: detail.nik },
                { label: dict.profile?.phone ?? "No. HP", value: detail.phone },
                { label: dict.profile?.address ?? "Alamat", value: detail.address },
                { label: dict.profile?.school ?? "Asal sekolah", value: detail.school },
                { label: t.table.present, value: detail.attendance.present },
                { label: t.table.late, value: detail.attendance.late },
                { label: t.table.absent, value: detail.attendance.absent },
                { label: t.stats.leave, value: detail.attendance.leave },
              ]
            : []
        }
        timeline={detail ? { entityType: "users", entityId: detail.id } : null}
        onClose={() => setDetail(null)}
      />
      <ConfirmModal
        open={!!deleting}
        message={dict.common.confirmDeleteNamed.replace("{name}", deleting?.name ?? "")}
        loading={deleteMutation.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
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
