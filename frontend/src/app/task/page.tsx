"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useMeQuery, useTasksQuery } from "../../lib/api";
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
  const tasksQuery = useTasksQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.tasks;

  const [msg, setMsg] = useState<string | null>(null);
  const [taskName, setTaskName] = useState("");
  const [descriptionTask, setDescriptionTask] = useState("");
  const [sendToUser, setSendToUser] = useState("");
  const [deadline, setDeadline] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [progressLinks, setProgressLinks] = useState<Record<string, string>>({});

  useEffect(() => {
    if (meQuery.isError || tasksQuery.isError) router.push("/sign-in");
  }, [meQuery.isError, tasksQuery.isError, router]);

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
    onSuccess: () => invalidateTasks(),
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
      void invalidateTasks();
    },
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
  const tasks = tasksQuery.data || [];

  return (
    <AppShell user={user} title={t.title}>
      {msg && (
        <div
          role="status"
          className="mb-4 rounded-xl bg-pink-50 dark:bg-pink-950/40 px-4 py-3 text-sm text-[#fa1fa6]"
        >
          {msg}
        </div>
      )}

      {user && user.role !== 3 && (
        <form
          onSubmit={handleAddTask}
          className="mb-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <input
            required
            value={taskName}
            onChange={(e) => setTaskName(e.target.value)}
            placeholder={t.taskNamePlaceholder}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
          />
          <input
            required
            type="email"
            value={sendToUser}
            onChange={(e) => setSendToUser(e.target.value)}
            placeholder={t.recipientPlaceholder}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
          />
          <input
            required
            type="datetime-local"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
          />
          <input
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder={t.linkPlaceholder}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
          />
          <textarea
            required
            value={descriptionTask}
            onChange={(e) => setDescriptionTask(e.target.value)}
            placeholder={t.descriptionPlaceholder}
            className="md:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={addMutation.isPending}
            className="md:col-span-2 rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2 text-sm font-semibold"
          >
            {t.add}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tasks.map((task) => (
          <div
            key={task.id}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <h2 className="font-bold text-base">{task.name}</h2>
                <span className="rounded-full bg-pink-100 text-[#fa1fa6] dark:bg-pink-950/60 dark:text-pink-300 px-2.5 py-0.5 text-xs font-semibold">
                  {task.status}
                </span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">
                {task.description}
              </p>
              <p className="text-xs text-slate-500">
                {t.forLabel}: {task.email} · {t.deadlineLabel}: {task.deadline}
              </p>
              {task.progressLink && (
                <p className="text-xs text-emerald-600 mt-1 break-all">
                  {t.progressLabel}: {task.progressLink}
                </p>
              )}
            </div>

            {user?.role === 3 ? (
              <div className="flex gap-2">
                <input
                  value={progressLinks[task.id] ?? task.progressLink ?? ""}
                  onChange={(e) =>
                    setProgressLinks({ ...progressLinks, [task.id]: e.target.value })
                  }
                  placeholder={t.progressInputPlaceholder}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    submitProgressMutation.mutate(
                      toSubmitTaskRequest({
                        id: task.id,
                        progressLink: progressLinks[task.id] || "",
                        progressNote: t.progressNote,
                      }),
                    )
                  }
                  className="rounded-xl bg-[#ff66c4] text-white px-3.5 py-1.5 text-xs font-semibold"
                >
                  {t.submit}
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => editMutation.mutate({ id: task.id, status: "Diterima" })}
                  className="rounded-xl bg-emerald-50 text-emerald-700 px-3 py-1.5 text-xs font-semibold"
                >
                  {t.accept}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(t.confirmDelete)) deleteMutation.mutate({ id: task.id });
                  }}
                  className="rounded-xl bg-rose-50 text-rose-600 px-3 py-1.5 text-xs font-semibold"
                >
                  {t.delete}
                </button>
              </div>
            )}
          </div>
        ))}
        {tasks.length === 0 && (
          <p className="text-sm text-slate-500">{t.empty}</p>
        )}
      </div>
    </AppShell>
  );
}
