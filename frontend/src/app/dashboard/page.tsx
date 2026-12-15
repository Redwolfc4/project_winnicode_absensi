"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useDashboardQuery, type UserPublic } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import type { MsgOptionalResponse } from "../../types/lib/api";

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useDashboardQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.dashboard;

  const [msg, setMsg] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);

  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobs, setJobs] = useState("Magang");
  const [departement, setDepartement] = useState("IT");
  const [mulaiKerja, setMulaiKerja] = useState("01 December 2026");
  const [akhirKerja, setAkhirKerja] = useState("31 December 2026");

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const invalidateDashboard = () =>
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });

  const absenMutation = useMutation({
    mutationFn: (payload: { user_id: string; status_hadir: string; action: "Masuk" | "Keluar" }) =>
      apiFetch<MsgOptionalResponse>("/api/dashboard/absen", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMsg(res.msg || t.success);
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const addUserMutation = useMutation({
    mutationFn: (payload: Record<string, string>) =>
      apiFetch<MsgOptionalResponse>("/api/dashboard/admin/add", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMsg(res.msg || t.userAdded);
      setShowAdd(false);
      setNama("");
      setEmail("");
      setPassword("");
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const editUserMutation = useMutation({
    mutationFn: (u: UserPublic) =>
      apiFetch<MsgOptionalResponse>("/api/dashboard/admin/edit", {
        method: "POST",
        body: JSON.stringify({
          id: u.id,
          nama: u.nama,
          departement: u.departement,
          jobs: u.jobs,
          mulai_kerja: u.mulai_kerja,
          akhir_kerja: u.akhir_kerja,
        }),
      }),
    onSuccess: (res) => {
      setMsg(res.msg || t.userUpdated);
      setEditingUser(null);
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const deleteUserMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<MsgOptionalResponse>(`/api/dashboard/admin/delete/${id}`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      setMsg(res.msg || t.userDeleted);
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const handleAddUser = (e: FormEvent) => {
    e.preventDefault();
    addUserMutation.mutate({
      nama,
      email,
      password,
      jobs,
      departement,
      mulai_kerja: mulaiKerja,
      akhir_kerja: akhirKerja,
    });
  };

  const handleEditUser = (e: FormEvent) => {
    e.preventDefault();
    if (editingUser) editUserMutation.mutate(editingUser);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        {t.loading}
      </div>
    );
  }

  const user = data?.user || null;

  return (
    <AppShell user={user} title={t.title}>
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
              { label: t.stats.present, val: user.absen.hadir, color: "text-emerald-600" },
              { label: t.stats.late, val: user.absen.telat, color: "text-amber-600" },
              { label: t.stats.absent, val: user.absen.tidak_hadir, color: "text-rose-600" },
              { label: t.stats.leave, val: user.absen.libur, color: "text-sky-600" },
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
              {t.workHours}: {user.waktu_awal_kerja || "08.00"} –{" "}
              {user.waktu_akhir_kerja || "17.00"} WIB
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={data?.today_status?.sudah_masuk || absenMutation.isPending}
                onClick={() =>
                  absenMutation.mutate({ user_id: user.id, status_hadir: "1", action: "Masuk" })
                }
                className="rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold transition"
              >
                {data?.today_status?.sudah_masuk ? t.alreadyCheckIn : t.checkIn}
              </button>
              <button
                type="button"
                disabled={
                  !data?.today_status?.sudah_masuk ||
                  data?.today_status?.sudah_keluar ||
                  absenMutation.isPending
                }
                onClick={() =>
                  absenMutation.mutate({ user_id: user.id, status_hadir: "1", action: "Keluar" })
                }
                className="rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold transition"
              >
                {data?.today_status?.sudah_keluar ? t.alreadyCheckOut : t.checkOut}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              {t.totalEmployees}: <strong>{data?.total ?? 0}</strong>
            </p>
            <div className="flex gap-2">
              <a
                href="/api/dashboard/export/csv"
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.exportCsv}
              </a>
              <button
                type="button"
                onClick={() => setShowAdd(!showAdd)}
                className="rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white px-4 py-2 text-sm font-semibold transition"
              >
                {t.addAccount}
              </button>
            </div>
          </div>

          {showAdd && (
            <form
              onSubmit={handleAddUser}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 md:grid-cols-3 gap-3"
            >
              <input
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder={dict.common.name}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={dict.common.email}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={dict.common.password}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <select
                value={jobs}
                onChange={(e) => setJobs(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="Magang">Magang</option>
                <option value="Karyawan">Karyawan</option>
              </select>
              <input
                value={departement}
                onChange={(e) => setDepartement(e.target.value)}
                placeholder={dict.common.department}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                <input
                  value={mulaiKerja}
                  onChange={(e) => setMulaiKerja(e.target.value)}
                  placeholder="01 December 2026"
                  className="w-1/2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-xs"
                />
                <input
                  value={akhirKerja}
                  onChange={(e) => setAkhirKerja(e.target.value)}
                  placeholder="31 December 2026"
                  className="w-1/2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={addUserMutation.isPending}
                className="md:col-span-3 rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2 text-sm font-semibold"
              >
                {t.saveNewAccount}
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">{t.table.name}</th>
                  <th className="px-4 py-3">{t.table.email}</th>
                  <th className="px-4 py-3">{t.table.jobsDept}</th>
                  <th className="px-4 py-3">{t.table.present}</th>
                  <th className="px-4 py-3">{t.table.late}</th>
                  <th className="px-4 py-3">{t.table.absent}</th>
                  <th className="px-4 py-3">{t.table.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.karyawan_magang || []).map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.nama}</td>
                    <td className="px-4 py-3 text-slate-500">{u.email}</td>
                    <td className="px-4 py-3">
                      {u.jobs} · {u.departement || "-"}
                    </td>
                    <td className="px-4 py-3">{u.absen.hadir}</td>
                    <td className="px-4 py-3">{u.absen.telat}</td>
                    <td className="px-4 py-3">{u.absen.tidak_hadir}</td>
                    <td className="px-4 py-3 flex gap-3">
                      <button
                        type="button"
                        onClick={() => setEditingUser(u)}
                        className="text-xs text-[#fa1fa6] hover:underline font-medium"
                      >
                        {dict.common.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(t.confirmDeleteUser)) deleteUserMutation.mutate(u.id);
                        }}
                        className="text-xs text-rose-600 hover:underline font-medium"
                      >
                        {dict.common.delete}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editingUser && (
            <form
              onSubmit={handleEditUser}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-800 p-5 grid grid-cols-1 md:grid-cols-3 gap-3"
            >
              <p className="md:col-span-3 font-semibold text-sm">
                {t.editAccount}: {editingUser.email}
              </p>
              <input
                value={editingUser.nama}
                onChange={(e) => setEditingUser({ ...editingUser, nama: e.target.value })}
                placeholder={dict.common.name}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                value={editingUser.departement}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, departement: e.target.value })
                }
                placeholder={dict.common.department}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <select
                value={editingUser.jobs}
                onChange={(e) => setEditingUser({ ...editingUser, jobs: e.target.value })}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="Magang">Magang</option>
                <option value="Karyawan">Karyawan</option>
              </select>
              <input
                value={editingUser.mulai_kerja}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, mulai_kerja: e.target.value })
                }
                placeholder={t.startPlaceholder}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                value={editingUser.akhir_kerja}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, akhir_kerja: e.target.value })
                }
                placeholder={t.endPlaceholder}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={editUserMutation.isPending}
                  className="flex-1 rounded-xl bg-[#ff66c4] text-white py-2 text-sm font-semibold"
                >
                  {dict.common.save}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-2 text-sm"
                >
                  {dict.common.cancel}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </AppShell>
  );
}
