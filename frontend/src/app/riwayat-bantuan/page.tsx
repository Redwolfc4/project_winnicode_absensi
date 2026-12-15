"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useMeQuery, useSupportTicketsQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { ApiMessageDtoSchema } from "../../dto/common";
import type { UpdateTicketStatusRequestDto } from "../../dto/support";

export default function RiwayatBantuanPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const ticketsQuery = useSupportTicketsQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.support;

  useEffect(() => {
    if (meQuery.isError || ticketsQuery.isError) router.push("/dashboard");
  }, [meQuery.isError, ticketsQuery.isError, router]);

  const statusMutation = useMutation({
    mutationFn: (payload: UpdateTicketStatusRequestDto) =>
      apiFetch("/api/update-status-bantuan", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["support-tickets"] }),
  });

  const user = meQuery.data || null;
  const items = ticketsQuery.data || [];

  return (
    <AppShell user={user} title={t.title}>
      <div className="space-y-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-mono font-bold text-[#fa1fa6]">
                  {item.ticketNo}
                </span>
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs">
                  {item.status}
                </span>
              </div>
              <p className="font-semibold text-sm">
                {item.name} ({item.email})
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                {item.message}
              </p>
            </div>
            {user?.role === 1 && (
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => statusMutation.mutate({ id: item.id, status: "Diproses" })}
                  className="rounded-xl bg-amber-50 text-amber-700 px-3 py-1.5 text-xs font-semibold"
                >
                  {t.processing}
                </button>
                <button
                  type="button"
                  onClick={() => statusMutation.mutate({ id: item.id, status: "Selesai" })}
                  className="rounded-xl bg-emerald-50 text-emerald-700 px-3 py-1.5 text-xs font-semibold"
                >
                  {t.done}
                </button>
              </div>
            )}
          </div>
        ))}
        {items.length === 0 && (
          <p className="text-sm text-slate-500">{t.empty}</p>
        )}
      </div>
    </AppShell>
  );
}
