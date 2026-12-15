"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import BaseModal from "../../components/ui/BaseModal";
import ConfirmModal from "../../components/ui/ConfirmModal";
import DataTable from "../../components/ui/DataTable";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import { getDictionary } from "../../languages";
import { apiFetch, fetchDashboard, useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { useServerTable } from "../../lib/useServerTable";
import { useUserFilters } from "../../lib/useUserFilters";
import type { User } from "../../models";
import type { DataTableColumn } from "../../types/components/ui/table";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  type AdminAddUserRequestDto,
  toAdminAddUserRequest,
  toAdminEditUserRequest,
} from "../../dto/dashboard";

const INPUT = "rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm";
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
  const me = meQuery.data;
  const jobOptions = me?.role === 1 ? ALL_JOBS : STAFF_JOBS;
  const filters = useUserFilters(table.filters, jobOptions);
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.dashboard;

  const [msg, setMsg] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobTitle, setJobTitle] = useState("Magang");
  const [department, setDepartment] = useState("IT");
  const [startDate, setStartDate] = useState("01 December 2026");
  const [endDate, setEndDate] = useState("31 December 2026");

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/dashboard");
  }, [meQuery.isError, table.query.isError, router]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["departments"] });
  };
  const post = async (path: string, body?: unknown) =>
    fromApiMessage(
      await apiFetch(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }, ApiMessageDtoSchema),
    );

  const addMutation = useMutation({
    mutationFn: (payload: AdminAddUserRequestDto) => post("/api/dashboard/admin/add", payload),
    onSuccess: (res) => {
      setMsg(res.message || t.userAdded);
      setShowAdd(false);
      setName("");
      setEmail("");
      setPassword("");
      refresh();
    },
    onError: (err: Error) => setMsg(err.message),
  });
  const editMutation = useMutation({
    mutationFn: (u: User) => post("/api/dashboard/admin/edit", toAdminEditUserRequest(u)),
    onSuccess: (res) => {
      setMsg(res.message || t.userUpdated);
      setEditing(null);
      refresh();
    },
    onError: (err: Error) => setMsg(err.message),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => post(`/api/dashboard/admin/delete/${id}`),
    onSuccess: (res) => {
      setMsg(res.message || t.userDeleted);
      setDeleting(null);
      refresh();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    addMutation.mutate(toAdminAddUserRequest({ name, email, password, jobTitle, department, startDate, endDate }));
  };
  const handleEdit = (e: FormEvent) => {
    e.preventDefault();
    if (editing) editMutation.mutate(editing);
  };

  const columns: DataTableColumn<User>[] = [
    { key: "name", label: t.table.name, sortable: true, render: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", label: t.table.email, sortable: true, render: (u) => <span className="text-slate-500">{u.email}</span> },
    { key: "jobs", label: t.table.jobsDept, sortable: true, render: (u) => `${u.jobTitle} · ${u.department || "-"}` },
    { key: "present", label: t.table.present, sortable: true, render: (u) => u.attendance.present },
    { key: "late", label: t.table.late, sortable: true, render: (u) => u.attendance.late },
    { key: "absent", label: t.table.absent, sortable: true, render: (u) => u.attendance.absent },
    {
      key: "action",
      label: t.table.action,
      render: (u) =>
        // Tidak boleh mengubah/menghapus akun bertingkat lebih tinggi dari diri sendiri.
        me && u.role >= me.role ? (
        <ActionMenu
          label={dict.table.openActions}
          items={[
            { label: dict.common.edit, onClick: () => setEditing(u) },
            ...(u.id !== me.id
              ? [{ label: dict.common.delete, variant: "danger" as const, onClick: () => setDeleting(u) }]
              : []),
          ]}
        />
        ) : null,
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
      {msg && (
        <div role="status" className="mb-4 rounded-xl bg-pink-50 px-4 py-2.5 text-sm text-[#fa1fa6] dark:bg-pink-950/40">
          {msg}
        </div>
      )}
      <TableFilterBar
        search={table.search}
        onSearchChange={table.setSearch}
        filters={filters}
        onFilterChange={table.setFilter}
      />
      <DataTable
        columns={columns}
        data={table.data?.interns ?? []}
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

      <BaseModal
        id="add-user-modal"
        overlay
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={t.addAccount}
        closeLabel={dict.common.close}
        actions={[
          { label: dict.common.cancel, variant: "secondary", onClick: () => setShowAdd(false) },
          { label: t.saveNewAccount, form: "add-user-form", loading: addMutation.isPending },
        ]}
      >
        <form id="add-user-form" onSubmit={handleAdd} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={dict.common.name} className={INPUT} />
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={dict.common.email} className={INPUT} />
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={dict.common.password} className={INPUT} />
          <select value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={`${INPUT} dark:bg-slate-900`}>
            {jobOptions.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
          <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder={dict.common.department} className={INPUT} />
          <div className="flex gap-2">
            <input value={startDate} onChange={(e) => setStartDate(e.target.value)} placeholder="01 December 2026" className={`w-1/2 ${INPUT}`} />
            <input value={endDate} onChange={(e) => setEndDate(e.target.value)} placeholder="31 December 2026" className={`w-1/2 ${INPUT}`} />
          </div>
        </form>
      </BaseModal>

      <BaseModal
        id="edit-user-modal"
        overlay
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `${t.editAccount}: ${editing.email}` : t.editAccount}
        closeLabel={dict.common.close}
        actions={[
          { label: dict.common.cancel, variant: "secondary", onClick: () => setEditing(null) },
          { label: dict.common.save, form: "edit-user-form", loading: editMutation.isPending },
        ]}
      >
        {editing && (
          <form id="edit-user-form" onSubmit={handleEdit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder={dict.common.name} className={INPUT} />
            <input value={editing.department} onChange={(e) => setEditing({ ...editing, department: e.target.value })} placeholder={dict.common.department} className={INPUT} />
            <select value={editing.jobTitle} onChange={(e) => setEditing({ ...editing, jobTitle: e.target.value })} className={`${INPUT} dark:bg-slate-900`}>
              {jobOptions.map((j) => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
            <input value={editing.startDate} onChange={(e) => setEditing({ ...editing, startDate: e.target.value })} placeholder={t.startPlaceholder} className={INPUT} />
            <input value={editing.endDate} onChange={(e) => setEditing({ ...editing, endDate: e.target.value })} placeholder={t.endPlaceholder} className={INPUT} />
          </form>
        )}
      </BaseModal>

      <ConfirmModal
        open={!!deleting}
        message={t.confirmDeleteUser}
        loading={deleteMutation.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
      />
    </AppShell>
  );
}
