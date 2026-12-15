"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import DataTable from "../../components/ui/DataTable";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import { getDictionary } from "../../languages";
import { apiFetch, fetchSupportTickets, useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { useServerTable } from "../../lib/useServerTable";
import type { SupportTicket } from "../../models";
import type { DataTableColumn } from "../../types/components/ui/table";
import { ApiMessageDtoSchema } from "../../dto/common";
import type { UpdateTicketStatusRequestDto } from "../../dto/support";

const STATUSES = ["Menunggu", "Diproses", "Selesai"];

export default function RiwayatBantuanPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const table = useServerTable({ key: "support-tickets", fetcher: fetchSupportTickets, total: (r) => r.total });
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.support;

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/dashboard");
  }, [meQuery.isError, table.query.isError, router]);

  const statusMutation = useMutation({
    mutationFn: (payload: UpdateTicketStatusRequestDto) =>
      apiFetch("/api/update-status-bantuan", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["support-tickets"] }),
  });

  const user = meQuery.data || null;
  const canEdit = user?.role === 1;

  const columns: DataTableColumn<SupportTicket>[] = [
    { key: "ticket", label: dict.table.ticket, sortable: true, render: (i) => <span className="font-mono text-xs font-bold text-[#fa1fa6]">{i.ticketNo}</span> },
    { key: "name", label: dict.common.name, sortable: true, render: (i) => i.name },
    { key: "email", label: dict.common.email, sortable: true, render: (i) => i.email },
    { key: "message", label: dict.table.message, render: (i) => <span className="line-clamp-2 max-w-md">{i.message}</span> },
    { key: "status", label: dict.table.status, sortable: true, render: (i) => <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs dark:bg-slate-800">{i.status}</span> },
    ...(canEdit
      ? [
          {
            key: "action",
            label: dict.table.actions,
            render: (i: SupportTicket) => (
              <ActionMenu
                label={dict.table.openActions}
                items={[
                  { label: t.processing, onClick: () => statusMutation.mutate({ id: i.id, status: "Diproses" }) },
                  { label: t.done, onClick: () => statusMutation.mutate({ id: i.id, status: "Selesai" }) },
                ]}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <AppShell user={user} title={t.title}>
      <TableFilterBar
        search={table.search}
        onSearchChange={table.setSearch}
        filters={[
          {
            key: "status",
            icon: "status",
            label: dict.table.status,
            value: table.filters.status ?? "",
            options: STATUSES.map((s) => ({ value: s, label: s })),
          },
        ]}
        onFilterChange={table.setFilter}
      />
      <DataTable
        columns={columns}
        data={table.data?.items ?? []}
        rowKey={(i) => i.id}
        loading={table.query.isFetching}
        sortBy={table.sortBy}
        sortDirection={table.sortDirection}
        onSort={table.toggleSort}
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
    </AppShell>
  );
}
