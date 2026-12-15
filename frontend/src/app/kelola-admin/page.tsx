"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useAdminsQuery, useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import type { MsgResponse } from "../../types/lib/api";

export default function KelolaAdminPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const adminsQuery = useAdminsQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.admins;

  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobs, setJobs] = useState("Sub Admin");
  const [departement, setDepartement] = useState("IT");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (meQuery.isError || adminsQuery.isError) router.push("/dashboard");
  }, [meQuery.isError, adminsQuery.isError, router]);

  const invalidateAdmins = () =>
    queryClient.invalidateQueries({ queryKey: ["admins"] });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, string>) =>
      apiFetch<MsgResponse>("/api/kelola-admin/create-account", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMsg(res.msg);
      setNama("");
      setEmail("");
      setPassword("");
      void invalidateAdmins();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch("/api/kelola-admin/delete", {
        method: "POST",
        body: JSON.stringify({ id }),
      }),
    onSuccess: () => invalidateAdmins(),
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate({ nama, email, password, jobs, departement });
  };

  const admins = adminsQuery.data?.admins || [];

  return (
    <AppShell user={meQuery.data?.user || null} title={t.title}>
      {msg && (
        <div role="status" className="mb-4 rounded-xl bg-pink-50 text-[#fa1fa6] px-4 py-2.5 text-sm">
          {msg}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="mb-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 md:grid-cols-5 gap-3"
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
          <option value="Sub Admin">Sub Admin</option>
          <option value="Admin">Admin</option>
        </select>
        <input
          value={departement}
          onChange={(e) => setDepartement(e.target.value)}
          placeholder={dict.common.department}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="md:col-span-5 rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2 text-sm font-semibold"
        >
          {t.create}
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">{t.table.name}</th>
              <th className="px-4 py-3">{t.table.email}</th>
              <th className="px-4 py-3">{t.table.role}</th>
              <th className="px-4 py-3">{t.table.department}</th>
              <th className="px-4 py-3">{t.table.action}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {admins.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-medium">{a.nama}</td>
                <td className="px-4 py-3">{a.email}</td>
                <td className="px-4 py-3">{a.jobs}</td>
                <td className="px-4 py-3">{a.departement || "-"}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(t.confirmDelete)) deleteMutation.mutate(a.id);
                    }}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    {dict.common.delete}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
