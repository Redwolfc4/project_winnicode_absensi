import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useAppStore } from "../store/useAppStore";
import {
  AbsenRecordSchema,
  FaqItemSchema,
  TaskItemSchema,
  UserPublicSchema,
} from "./schemas";

export type { AbsenRecord, FaqItem, TaskItem, UserPublic } from "./schemas";
export type {
  AskResponse,
  ForgetResponse,
  MsgOptionalResponse,
  MsgResponse,
  OtpResponse,
  SignInResponse,
  SignUpResponse,
} from "../types/lib/api";

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
  schema?: z.ZodType<T>
): Promise<T> {
  const token =
    typeof window !== "undefined" ? useAppStore.getState().token : null;

  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { msg?: string }).msg || `Request gagal (${res.status})`;
    throw new Error(message);
  }
  return schema ? schema.parse(data) : (data as T);
}

const MeResponseSchema = z.object({ user: UserPublicSchema });
const DashboardResponseSchema = z.object({
  user: UserPublicSchema,
  today_status: z
    .object({
      sudah_masuk: z.boolean(),
      sudah_keluar: z.boolean(),
    })
    .optional(),
  karyawan_magang: z.array(UserPublicSchema).optional(),
  total: z.number().optional(),
});
const AttendanceResponseSchema = z.object({ items: z.array(AbsenRecordSchema) });
const TasksResponseSchema = z.object({ items: z.array(TaskItemSchema) });
const AdminsResponseSchema = z.object({ admins: z.array(UserPublicSchema) });
const SupportResponseSchema = z.object({ items: z.array(FaqItemSchema) });

export const useMeQuery = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch("/api/auth/me", {}, MeResponseSchema),
  });

export const useDashboardQuery = () =>
  useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiFetch("/api/dashboard", {}, DashboardResponseSchema),
  });

export const useAttendanceQuery = () =>
  useQuery({
    queryKey: ["attendance"],
    queryFn: () => apiFetch("/api/riwayat-kehadiran", {}, AttendanceResponseSchema),
  });

export const useTasksQuery = () =>
  useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiFetch("/api/tasks", {}, TasksResponseSchema),
  });

export const useAdminsQuery = () =>
  useQuery({
    queryKey: ["admins"],
    queryFn: () => apiFetch("/api/kelola-admin", {}, AdminsResponseSchema),
  });

export const useSupportTicketsQuery = () =>
  useQuery({
    queryKey: ["support-tickets"],
    queryFn: () => apiFetch("/api/riwayat-bantuan", {}, SupportResponseSchema),
  });

export const useProfileQuery = () =>
  useQuery({
    queryKey: ["profile"],
    queryFn: () => apiFetch("/api/profiles", {}, MeResponseSchema),
  });
