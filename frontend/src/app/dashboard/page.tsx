"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AttendanceCapture, {
  type AttendanceCaptureResult,
} from "../../components/attendance/AttendanceCapture";
import { getDictionary } from "../../languages";
import { apiFetch, useDashboardQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import type { User } from "../../models";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  type AdminAddUserRequestDto,
  toAdminAddUserRequest,
  toAdminEditUserRequest,
} from "../../dto/dashboard";

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useDashboardQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.dashboard;

  const [msg, setMsg] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"Masuk" | "Keluar" | null>(null);
  const faceRequired = process.env.NEXT_PUBLIC_FACE_REQUIRED === "true";
  const [showAdd, setShowAdd] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobTitle, setJobTitle] = useState("Magang");
  const [department, setDepartment] = useState("IT");
  const [startDate, setStartDate] = useState("01 December 2026");
  const [endDate, setEndDate] = useState("31 December 2026");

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

  const addUserMutation = useMutation({
    mutationFn: async (payload: AdminAddUserRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/dashboard/admin/add", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message || t.userAdded);
      setShowAdd(false);
      setName("");
      setEmail("");
      setPassword("");
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const editUserMutation = useMutation({
    mutationFn: async (u: User) =>
      fromApiMessage(
        await apiFetch("/api/dashboard/admin/edit", {
          method: "POST",
          body: JSON.stringify(toAdminEditUserRequest(u)),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message || t.userUpdated);
      setEditingUser(null);
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (id: string) =>
      fromApiMessage(
        await apiFetch(`/api/dashboard/admin/delete/${id}`, {
          method: "POST",
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message || t.userDeleted);
      void invalidateDashboard();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const handleAddUser = (e: FormEvent) => {
    e.preventDefault();
    addUserMutation.mutate(
      toAdminAddUserRequest({ name, email, password, jobTitle, department, startDate, endDate }),
    );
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
                value={name}
                onChange={(e) => setName(e.target.value)}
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
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="Magang">Magang</option>
                <option value="Karyawan">Karyawan</option>
              </select>
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={dict.common.department}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                <input
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  placeholder="01 December 2026"
                  className="w-1/2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-xs"
                />
                <input
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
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
                {(data?.interns || []).map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.name}</td>
                    <td className="px-4 py-3 text-slate-500">{u.email}</td>
                    <td className="px-4 py-3">
                      {u.jobTitle} · {u.department || "-"}
                    </td>
                    <td className="px-4 py-3">{u.attendance.present}</td>
                    <td className="px-4 py-3">{u.attendance.late}</td>
                    <td className="px-4 py-3">{u.attendance.absent}</td>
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
                value={editingUser.name}
                onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                placeholder={dict.common.name}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                value={editingUser.department}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, department: e.target.value })
                }
                placeholder={dict.common.department}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <select
                value={editingUser.jobTitle}
                onChange={(e) => setEditingUser({ ...editingUser, jobTitle: e.target.value })}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="Magang">Magang</option>
                <option value="Karyawan">Karyawan</option>
              </select>
              <input
                value={editingUser.startDate}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, startDate: e.target.value })
                }
                placeholder={t.startPlaceholder}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                value={editingUser.endDate}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, endDate: e.target.value })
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
