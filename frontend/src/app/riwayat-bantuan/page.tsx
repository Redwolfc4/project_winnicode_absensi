"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import DataTable from "../../components/ui/DataTable";
import DetailModal from "../../components/ui/DetailModal";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import TableBulkBar from "../../components/ui/TableBulkBar";
import { getDictionary } from "../../languages";
import { apiFetch, fetchSupportTickets, useMeQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { usePermission } from "../../hooks/usePermission";
import { useServerTable } from "../../lib/useServerTable";
import { useSelection } from "../../lib/useSelection";
import { buildExportUrl, downloadExport } from "../../lib/exportDownload";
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
  const selection = useSelection(`${table.search}|${JSON.stringify(table.filters)}`);
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.support;
  const [detail, setDetail] = useState<SupportTicket | null>(null);

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/dashboard");
  }, [meQuery.isError, table.query.isError, router]);

  const statusMutation = useMutation({
    mutationFn: (payload: UpdateTicketStatusRequestDto) =>
      apiFetch("/api/update-status-bantuan", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-timeline", "faq"] });
    },
  });

  const handleExport = (format: "csv" | "xlsx") => {
    downloadExport(
      buildExportUrl("/api/riwayat-bantuan/export", format, selection.selectedKeys, {
        q: table.search || undefined,
        ...table.filters,
        ...(table.sortBy
          ? { sort_by: table.sortBy, sort_dir: table.sortDirection ?? "asc" }
          : {}),
      }),
    );
  };

  const user = meQuery.data || null;
  const { allowed: canEdit } = usePermission("bantuan.manage");

  const rowActions = (i: SupportTicket) => [
    { label: dict.forms.detail, onClick: () => setDetail(i) },
    ...(canEdit
      ? [
          { label: t.processing, onClick: () => statusMutation.mutate({ id: i.id, status: "Diproses" }) },
          { label: t.done, onClick: () => statusMutation.mutate({ id: i.id, status: "Selesai" }) },
        ]
      : []),
  ];

  const columns: DataTableColumn<SupportTicket>[] = [
    { key: "ticket", label: dict.table.ticket, sortable: true, render: (i) => <span className="font-mono text-xs font-bold text-[#fa1fa6]">{i.ticketNo}</span> },
    { key: "name", label: dict.common.name, sortable: true, render: (i) => i.name },
    { key: "email", label: dict.common.email, sortable: true, render: (i) => i.email },
    { key: "message", label: dict.table.message, render: (i) => <span className="line-clamp-2 max-w-md">{i.message}</span> },
    { key: "status", label: dict.table.status, sortable: true, render: (i) => <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs dark:bg-slate-800">{i.status}</span> },
    { key: "created", label: dict.table.date, sortable: true, render: (i) => <span className="text-xs text-slate-500">{i.createdAt || "-"}</span> },
    {
      key: "action",
      label: dict.table.actions,
      render: (i) => <ActionMenu label={dict.table.openActions} items={rowActions(i)} />,
    },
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
      <TableBulkBar
        selectedText={dict.common.selectedCount.replace("{count}", String(selection.count))}
        selectedCount={selection.count}
        exportCsvLabel={dict.dashboard.exportCsv}
        exportExcelLabel={dict.common.exportExcel}
        onExport={handleExport}
      />
      <DataTable
        columns={columns}
        data={table.data?.items ?? []}
        rowKey={(i) => i.id}
        selectable
        selectedKeys={selection.selectedKeys}
        onToggleRow={selection.toggle}
        onToggleAll={(checked) =>
          selection.toggleAll((table.data?.items ?? []).map((i) => i.id), checked)
        }
        selectAllLabel={dict.common.selectAllRows}
        selectRowLabel={dict.common.selectRow}
        loading={table.query.isFetching}
        sortBy={table.sortBy}
        sortDirection={table.sortDirection}
        onSort={table.toggleSort}
        onRowDoubleClick={(i) => setDetail(i)}
        rowContextMenu={rowActions}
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
      <DetailModal
        open={!!detail}
        title={detail ? `${dict.forms.detailTicket} — ${detail.ticketNo}` : ""}
        entries={
          detail
            ? [
                { label: dict.table.ticket, value: detail.ticketNo },
                { label: dict.common.name, value: detail.name },
                { label: dict.common.email, value: detail.email },
                { label: dict.table.status, value: detail.status },
                { label: dict.table.message, value: detail.message },
                { label: dict.table.date ?? "Tanggal", value: detail.createdAt },
              ]
            : []
        }
        timeline={detail ? { entityType: "faq", entityId: detail.id } : null}
        onClose={() => setDetail(null)}
      />
    </AppShell>
  );
}
