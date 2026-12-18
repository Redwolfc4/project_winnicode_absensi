"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { z } from "zod";
import { getDictionary } from "../../languages";
import { usePermission } from "../../hooks/usePermission";
import { apiFetch, fetchDashboard } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import type { User } from "../../models";

const inputCls =
  "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm";
const btnCls =
  "rounded-xl bg-[#ff66c4] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#fa1fa6] disabled:opacity-50";
const cardCls =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4";

const BroadcastResponseSchema = z.object({
  result: z.string(),
  msg: z.string().optional(),
  queued: z.number().optional(),
});
const CronResponseSchema = z.object({
  result: z.string(),
  marked_absent: z.number(),
});
const HealthResponseSchema = z.object({
  result: z.string().optional(),
  status: z.string().optional(),
});

/** Alat admin di halaman Pengaturan: broadcast notifikasi, cron alpa, dan status server. */
export default function AdminTools() {
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.adminTools;
  const { allowed, loading } = usePermission("admin.manage");

  const [mode, setMode] = useState<"user" | "all">("user");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const usersQuery = useQuery({
    queryKey: ["admin-tools", "users", deferredSearch],
    queryFn: () => fetchDashboard(`q=${encodeURIComponent(deferredSearch)}&scope=all`),
    enabled: allowed && mode === "user",
  });

  const healthQuery = useQuery({
    queryKey: ["admin-tools", "health"],
    queryFn: () => apiFetch("/api/health", {}, HealthResponseSchema),
    enabled: allowed,
    refetchInterval: 60_000,
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      apiFetch(
        "/api/notifications/broadcast",
        {
          method: "POST",
          body: JSON.stringify({
            ...(mode === "user" && selectedUser ? { user_ids: [selectedUser.id] } : {}),
            title: title.trim(),
            body: body.trim(),
          }),
        },
        BroadcastResponseSchema,
      ),
    onSuccess: () => {
      setTitle("");
      setBody("");
    },
  });

  const cronMutation = useMutation({
    mutationFn: () => apiFetch("/api/cron_task", {}, CronResponseSchema),
  });

  if (loading || !allowed) return null;

  const canSend =
    title.trim().length > 0 && body.trim().length > 0 && !sendMutation.isPending &&
    (mode === "all" || !!selectedUser);

  return (
    <div className="space-y-5">
      <div className={cardCls}>
        <h3 className="text-sm font-bold">{t.notifyTitle}</h3>
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="notify-target" checked={mode === "user"} onChange={() => setMode("user")} className="accent-pink-500" />
            {t.targetUser}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="notify-target" checked={mode === "all"} onChange={() => setMode("all")} className="accent-pink-500" />
            {t.targetAll}
          </label>
        </div>

        {mode === "user" && (
          <div className="space-y-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchUser}
              aria-label={t.searchUser}
              className={inputCls}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {(usersQuery.data?.interns ?? []).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelectedUser(u)}
                  className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
                    selectedUser?.id === u.id
                      ? "border-pink-400 bg-pink-50 dark:bg-pink-950/40"
                      : "border-slate-200 hover:border-pink-300 dark:border-slate-700"
                  }`}
                >
                  <span className="font-medium">{u.name}</span>{" "}
                  <span className="text-slate-500">· {u.email}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.titleLabel} aria-label={t.titleLabel} maxLength={120} className={inputCls} />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.bodyLabel} aria-label={t.bodyLabel} maxLength={1000} rows={3} className={inputCls} />
        </div>

        <button type="button" disabled={!canSend} onClick={() => sendMutation.mutate()} className={btnCls}>
          {sendMutation.isSuccess ? t.sent : t.send}
        </button>
        {sendMutation.isError && (
          <p role="alert" className="text-xs text-rose-600">
            {dict.common.failed}
          </p>
        )}
      </div>

      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium">{t.cronTitle}</span>
          <button type="button" disabled={cronMutation.isPending} onClick={() => cronMutation.mutate()} className={btnCls}>
            {t.runCron}
          </button>
        </div>
        {cronMutation.isSuccess && (
          <p className="text-sm text-emerald-600">
            {t.cronDone}: {cronMutation.data.marked_absent} {t.markedAbsent}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <span className="text-sm font-medium">{t.health}</span>
          <span className={`flex items-center gap-1.5 text-sm font-medium ${healthQuery.data ? "text-emerald-600" : "text-slate-400"}`}>
            <span className={`h-2 w-2 rounded-full ${healthQuery.data ? "bg-emerald-500" : "bg-slate-300"}`} />
            {healthQuery.data ? t.ok : "—"}
          </span>
        </div>
      </div>
    </div>
  );
}
