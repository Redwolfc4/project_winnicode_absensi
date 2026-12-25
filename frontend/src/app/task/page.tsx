"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import ActionMenu from "../../components/ui/ActionMenu";
import BaseModal from "../../components/ui/BaseModal";
import DetailModal from "../../components/ui/DetailModal";
import FormField from "../../components/ui/FormField";
import LinkOrUploadField from "../../components/ui/LinkOrUploadField";
import LinkValue from "../../components/ui/LinkValue";
import TaskFormModal, { type TaskFormValues } from "../../components/tasks/TaskFormModal";
import { TaskWorkflowBar, TaskWorkflowSummary } from "../../components/tasks/TaskWorkflowBar";
import ConfirmModal from "../../components/ui/ConfirmModal";
import DataTable from "../../components/ui/DataTable";
import Pagination from "../../components/ui/Pagination";
import TableFilterBar from "../../components/ui/TableFilterBar";
import TableBulkBar from "../../components/ui/TableBulkBar";
import { getDictionary } from "../../languages";
import { apiFetch, fetchTasks, useMeQuery } from "../../lib/api";
import { useServerTable } from "../../lib/useServerTable";
import { useSelection } from "../../lib/useSelection";
import { buildExportUrl, downloadExport } from "../../lib/exportDownload";
import type { Task } from "../../models";
import type { DataTableColumn } from "../../types/components/ui/table";
import { useLanguage } from "../../lib/useLanguage";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  type AddTaskRequestDto,
  type DeleteTaskRequestDto,
  type SubmitTaskRequestDto,
  type UpdateTaskRequestDto,
  TaskWorkflowResponseDtoSchema,
  toAddTaskRequest,
  toSubmitTaskRequest,
} from "../../dto/tasks";

export default function TaskPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useMeQuery();
  const table = useServerTable({
    key: "tasks",
    fetcher: fetchTasks,
    total: (r) => r.total,
  });
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const selection = useSelection(`${table.search}|${JSON.stringify(table.filters)}`);
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.tasks;

  const [showAdd, setShowAdd] = useState(false);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [progressTask, setProgressTask] = useState<Task | null>(null);
  const [progressLink, setProgressLink] = useState("");
  const [progressNote, setProgressNote] = useState("");
  const [progressError, setProgressError] = useState("");
  const [detail, setDetail] = useState<Task | null>(null);

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/sign-in");
  }, [meQuery.isError, table.query.isError, router]);

  const invalidateTasks = () => {
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["activity-timeline", "tasks"] });
  };

  const addMutation = useMutation({
    mutationFn: async (payload: AddTaskRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/tasks/add", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setShowAdd(false);
      void invalidateTasks();
    },
  });

  const editMutation = useMutation({
    mutationFn: (payload: UpdateTaskRequestDto) =>
      apiFetch("/api/tasks/edit", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => invalidateTasks(),
  });

  const advanceMutation = useMutation({
    mutationFn: (payload: { id: string }) =>
      apiFetch("/api/tasks/advance", {
        method: "POST",
        body: JSON.stringify(payload),
      }, TaskWorkflowResponseDtoSchema),
    onSuccess: (res, vars) => {
      setDetail((prev) =>
        prev && prev.id === vars.id
          ? { ...prev, status: res.status, step: res.step, totalSteps: res.total_steps }
          : prev,
      );
      void invalidateTasks();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (payload: DeleteTaskRequestDto) =>
      apiFetch("/api/tasks/delete", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => {
      setDeleting(null);
      void invalidateTasks();
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch("/api/tasks/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids }),
      }, ApiMessageDtoSchema),
    onSuccess: () => {
      setShowBulkConfirm(false);
      selection.clear();
      void invalidateTasks();
    },
  });

  const handleBulkDelete = () => {
    if (selection.selectedKeys.size) setShowBulkConfirm(true);
  };

  const handleExport = (format: "csv" | "xlsx") => {
    downloadExport(
      buildExportUrl("/api/tasks/export", format, selection.selectedKeys, {
        q: table.search || undefined,
        ...table.filters,
        ...(table.sortBy
          ? { sort_by: table.sortBy, sort_dir: table.sortDirection ?? "asc" }
          : {}),
      }),
    );
  };

  const submitProgressMutation = useMutation({
    mutationFn: async (payload: SubmitTaskRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/tasks/user/update", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setProgressTask(null);
      void invalidateTasks();
    },
  });

  const handleAddTask = (v: TaskFormValues) =>
    addMutation.mutate(
      toAddTaskRequest({
        name: v.name,
        description: v.description,
        inputLink: v.inputLink.trim(),
        deadline: v.deadline,
        sendToUser: v.sendToUser,
      }),
    );

  const submitProgress = () => {
    if (!progressTask) return;
    const link = progressLink.trim();
    if (!link) return setProgressError(dict.forms.err.required);
    if (!/^(https?:\/\/|\/api\/uploads\/document\/)/i.test(link)) return setProgressError(dict.forms.err.url);
    setProgressError("");
    submitProgressMutation.mutate(
      toSubmitTaskRequest({ id: progressTask.id, progressLink: link, progressNote: progressNote.trim() }),
    );
  };

  const user = meQuery.data || null;
  const isIntern = user?.role === 3;

  const rowActions = (k: Task) => [
    { label: dict.forms.detail, onClick: () => setDetail(k) },
    ...(isIntern
      ? k.status === "Pending" || k.status === "Diterima"
        ? [
            {
              label: t.submit,
              onClick: () => {
                setProgressLink(k.progressLink ?? "");
                setProgressNote(k.progressNote ?? "");
                setProgressError("");
                setProgressTask(k);
              },
            },
          ]
        : []
      : [
          ...(k.status !== "Selesai"
            ? [{ label: "+1 Workflow", onClick: () => advanceMutation.mutate({ id: k.id }) }]
            : []),
          { label: t.accept, onClick: () => editMutation.mutate({ id: k.id, status: "Diterima" }) },
          { label: t.done, onClick: () => editMutation.mutate({ id: k.id, status: "Selesai" }) },
          { label: t.delete, variant: "danger" as const, onClick: () => setDeleting(k) },
        ]),
  ];

  const columns: DataTableColumn<Task>[] = [
    {
      key: "name",
      label: t.taskNamePlaceholder,
      sortable: true,
      render: (k) => (
        <div>
          <p className="font-medium">{k.name}</p>
          <p className="line-clamp-1 max-w-xs text-xs text-slate-500">{k.description}</p>
        </div>
      ),
    },
    { key: "email", label: t.forLabel, sortable: true, render: (k) => k.email },
    { key: "deadline", label: t.deadlineLabel, sortable: true, render: (k) => k.deadline },
    {
      key: "status",
      label: dict.table.status,
      sortable: true,
      render: (k) => (
        <TaskWorkflowBar
          status={k.status}
          step={k.step}
          totalSteps={k.totalSteps}
          variant="compact"
          onAdvance={!isIntern && k.status !== "Selesai" ? () => advanceMutation.mutate({ id: k.id }) : undefined}
          advancing={advanceMutation.isPending && advanceMutation.variables?.id === k.id}
        />
      ),
    },
    {
      key: "progress",
      label: t.progressLabel,
      render: (k) => <span className="break-all text-xs text-emerald-600">{k.progressLink || "-"}</span>,
    },
    {
      key: "action",
      label: dict.table.actions,
      render: (k) => <ActionMenu label={dict.table.openActions} items={rowActions(k)} />,
    },
  ];

  const addButton =
    user && !isIntern ? (
      <button
        type="button"
        onClick={() => setShowAdd(true)}
        className="rounded-xl bg-[#ff66c4] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#fa1fa6]"
      >
        {t.add}
      </button>
    ) : null;

  return (
    <AppShell user={user} title={t.title} actions={addButton}>
      <TaskWorkflowSummary items={table.data?.items ?? []} />
      <TableFilterBar
        search={table.search}
        onSearchChange={table.setSearch}
        filters={[
          {
            key: "status",
            icon: "status",
            label: dict.table.status,
            value: table.filters.status ?? "",
            options: ["Pending", "Submitted", "Diterima", "Selesai"].map((v) => ({ value: v, label: v })),
          },
        ]}
        onFilterChange={table.setFilter}
      />
      <TableBulkBar
        selectedText={dict.common.selectedCount.replace("{count}", String(selection.count))}
        selectedCount={selection.count}
        exportCsvLabel={dict.dashboard.exportCsv}
        exportExcelLabel={dict.common.exportExcel}
        deleteLabel={!isIntern ? dict.common.deleteSelected : undefined}
        onExport={handleExport}
        onDelete={!isIntern ? handleBulkDelete : undefined}
        disabled={bulkDeleteMutation.isPending}
      />
      <DataTable
        columns={columns}
        data={table.data?.items ?? []}
        rowKey={(k) => k.id}
        selectable
        selectedKeys={selection.selectedKeys}
        onToggleRow={selection.toggle}
        onToggleAll={(checked) =>
          selection.toggleAll((table.data?.items ?? []).map((k) => k.id), checked)
        }
        selectAllLabel={dict.common.selectAllRows}
        selectRowLabel={dict.common.selectRow}
        loading={table.query.isFetching}
        sortBy={table.sortBy}
        sortDirection={table.sortDirection}
        onSort={table.toggleSort}
        onRowDoubleClick={(k) => setDetail(k)}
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

      <TaskFormModal
        key={showAdd ? "open" : "closed"}
        open={showAdd}
        title={t.add}
        loading={addMutation.isPending}
        onSubmit={handleAddTask}
        onClose={() => setShowAdd(false)}
      />

      <BaseModal
        id="progress-task-modal"
        overlay
        open={!!progressTask}
        onClose={() => setProgressTask(null)}
        title={progressTask?.name ?? t.progressLabel}
        closeLabel={dict.common.close}
        actions={[
          { label: dict.common.cancel, variant: "secondary", onClick: () => setProgressTask(null) },
          {
            label: t.submit,
            loading: submitProgressMutation.isPending,
            onClick: submitProgress,
          },
        ]}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitProgress();
          }}
        >
          <FormField label={dict.forms.label.progressLink} htmlFor="progress-link" hint={dict.forms.help.progressLink} error={progressError} required>
            <LinkOrUploadField
              key={progressTask?.id}
              id="progress-link"
              name="progressLink"
              invalid={!!progressError}
              describedBy="progress-link-helper"
              value={progressLink}
              onChange={(val) => {
                setProgressLink(val);
                setProgressError("");
              }}
            />
          </FormField>
          <FormField label={t.progressNoteLabel} htmlFor="progress-note">
            <textarea
              id="progress-note"
              name="progressNote"
              value={progressNote}
              onChange={(e) => setProgressNote(e.target.value)}
              placeholder={t.progressNotePlaceholder}
              maxLength={500}
              rows={3}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
            />
          </FormField>
        </form>
      </BaseModal>

      <DetailModal
        open={!!detail}
        title={detail ? `${dict.forms.detailTask} — ${detail.name}` : ""}
        entries={
          detail
            ? [
                { label: dict.forms.label.taskName, value: detail.name },
                { label: t.forLabel, value: detail.email },
                { label: dict.forms.label.deadline, value: detail.deadline },
                {
                  label: dict.table.status,
                  value: (
                    <TaskWorkflowBar
                      status={detail.status}
                      step={detail.step}
                      totalSteps={detail.totalSteps}
                      variant="full"
                      onAdvance={!isIntern && detail.status !== "Selesai" ? () => advanceMutation.mutate({ id: detail.id }) : undefined}
                      advancing={advanceMutation.isPending && advanceMutation.variables?.id === detail.id}
                    />
                  ),
                },
                { label: dict.forms.label.description, value: detail.description },
                { label: dict.forms.label.jobs, value: detail.jobTitle },
                { label: dict.forms.label.department, value: detail.department },
                { label: dict.forms.label.link, value: <LinkValue url={detail.inputLink} /> },
                { label: dict.forms.label.progressLink, value: <LinkValue url={detail.progressLink} /> },
                { label: t.progressNoteLabel, value: detail.progressNote },
              ]
            : []
        }
        timeline={detail ? { entityType: "tasks", entityId: detail.id } : null}
        onClose={() => setDetail(null)}
      />

      <ConfirmModal
        open={!!deleting}
        message={dict.common.confirmDeleteNamed.replace("{name}", deleting?.name ?? "")}
        loading={deleteMutation.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate({ id: deleting.id })}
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
