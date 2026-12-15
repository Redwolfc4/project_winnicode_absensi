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
import { apiFetch, fetchTasks, useMeQuery } from "../../lib/api";
import { useServerTable } from "../../lib/useServerTable";
import type { Task } from "../../models";
import type { DataTableColumn } from "../../types/components/ui/table";
import { useLanguage } from "../../lib/useLanguage";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  type AddTaskRequestDto,
  type DeleteTaskRequestDto,
  type SubmitTaskRequestDto,
  type UpdateTaskRequestDto,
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
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.tasks;

  const [msg, setMsg] = useState<string | null>(null);
  const [taskName, setTaskName] = useState("");
  const [descriptionTask, setDescriptionTask] = useState("");
  const [sendToUser, setSendToUser] = useState("");
  const [deadline, setDeadline] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [progressTask, setProgressTask] = useState<Task | null>(null);
  const [progressLink, setProgressLink] = useState("");

  useEffect(() => {
    if (meQuery.isError || table.query.isError) router.push("/sign-in");
  }, [meQuery.isError, table.query.isError, router]);

  const invalidateTasks = () => queryClient.invalidateQueries({ queryKey: ["tasks"] });

  const addMutation = useMutation({
    mutationFn: async (payload: AddTaskRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/tasks/add", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message ?? null);
      setTaskName("");
      setDescriptionTask("");
      setSendToUser("");
      setShowAdd(false);
      void invalidateTasks();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const editMutation = useMutation({
    mutationFn: (payload: UpdateTaskRequestDto) =>
      apiFetch("/api/tasks/edit", {
        method: "POST",
        body: JSON.stringify(payload),
      }, ApiMessageDtoSchema),
    onSuccess: () => invalidateTasks(),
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

  const submitProgressMutation = useMutation({
    mutationFn: async (payload: SubmitTaskRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/tasks/user/update", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message ?? null);
      setProgressTask(null);
      void invalidateTasks();
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const handleAddTask = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    addMutation.mutate(
      toAddTaskRequest({
        name: taskName,
        description: descriptionTask,
        inputLink: linkInput,
        deadline,
        sendToUser,
      }),
    );
  };

  const user = meQuery.data || null;
  const isIntern = user?.role === 3;
  const INPUT = "rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm";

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
        <span className="rounded-full bg-pink-100 px-2.5 py-0.5 text-xs font-semibold text-[#fa1fa6] dark:bg-pink-950/60 dark:text-pink-300">
          {k.status}
        </span>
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
      render: (k) => (
        <ActionMenu
          label={dict.table.openActions}
          items={
            isIntern
              ? [
                  {
                    label: t.submit,
                    onClick: () => {
                      setProgressLink(k.progressLink ?? "");
                      setProgressTask(k);
                    },
                  },
                ]
              : [
                  { label: t.accept, onClick: () => editMutation.mutate({ id: k.id, status: "Diterima" }) },
                  { label: t.delete, variant: "danger", onClick: () => setDeleting(k) },
                ]
          }
        />
      ),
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
      {msg && (
        <div
          role="status"
          className="mb-4 rounded-xl bg-pink-50 dark:bg-pink-950/40 px-4 py-3 text-sm text-[#fa1fa6]"
        >
          {msg}
        </div>
      )}

      <TableFilterBar
        search={table.search}
        onSearchChange={table.setSearch}
        filters={[
          {
            key: "status",
            icon: "status",
            label: dict.table.status,
            value: table.filters.status ?? "",
            options: ["Pending", "Diterima", "Selesai"].map((v) => ({ value: v, label: v })),
          },
        ]}
        onFilterChange={table.setFilter}
      />
      <DataTable
        columns={columns}
        data={table.data?.items ?? []}
        rowKey={(k) => k.id}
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

      <BaseModal
        id="add-task-modal"
        overlay
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={t.add}
        closeLabel={dict.common.close}
        actions={[
          { label: dict.common.cancel, variant: "secondary", onClick: () => setShowAdd(false) },
          { label: dict.common.save, form: "add-task-form", loading: addMutation.isPending },
        ]}
      >
        <form id="add-task-form" onSubmit={handleAddTask} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input required value={taskName} onChange={(e) => setTaskName(e.target.value)} placeholder={t.taskNamePlaceholder} className={INPUT} />
          <input required type="email" value={sendToUser} onChange={(e) => setSendToUser(e.target.value)} placeholder={t.recipientPlaceholder} className={INPUT} />
          <input required type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={INPUT} />
          <input value={linkInput} onChange={(e) => setLinkInput(e.target.value)} placeholder={t.linkPlaceholder} className={INPUT} />
          <textarea required value={descriptionTask} onChange={(e) => setDescriptionTask(e.target.value)} placeholder={t.descriptionPlaceholder} className={`sm:col-span-2 ${INPUT}`} />
        </form>
      </BaseModal>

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
            onClick: () =>
              progressTask &&
              submitProgressMutation.mutate(
                toSubmitTaskRequest({
                  id: progressTask.id,
                  progressLink,
                  progressNote: t.progressNote,
                }),
              ),
          },
        ]}
      >
        <input
          value={progressLink}
          onChange={(e) => setProgressLink(e.target.value)}
          placeholder={t.progressInputPlaceholder}
          className={`w-full ${INPUT}`}
        />
      </BaseModal>

      <ConfirmModal
        open={!!deleting}
        message={t.confirmDelete}
        loading={deleteMutation.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate({ id: deleting.id })}
      />
    </AppShell>
  );
}
