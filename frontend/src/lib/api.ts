import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { AttendanceRecord, SupportTicket, Task, User } from "../models";
import { AdminListResponseDtoSchema, fromAdminListResponse } from "../dto/admins";
import {
  AttendanceListResponseDtoSchema,
  fromAttendanceListResponse,
} from "../dto/attendance";
import { MeResponseDtoSchema, fromMeResponse } from "../dto/auth/session";
import { DashboardResponseDtoSchema, fromDashboardResponse } from "../dto/dashboard";
import { SupportListResponseDtoSchema, fromSupportListResponse } from "../dto/support";
import { TaskListResponseDtoSchema, fromTaskListResponse } from "../dto/tasks";

/** Endpoint yang tidak memicu refresh otomatis (kegagalan login bukan karena sesi habis). */
const NO_REFRESH_PREFIXES = [
  "/api/auth/sign-in",
  "/api/auth/sign-up",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/forget",
];

let inflightRefresh: Promise<boolean> | null = null;

/**
 * Menukar refresh token (cookie HttpOnly) menjadi access token baru.
 * Panggilan paralel berbagi satu permintaan yang sama.
 */
export function refreshSession(): Promise<boolean> {
  if (!inflightRefresh) {
    inflightRefresh = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        inflightRefresh = null;
      });
  }
  return inflightRefresh;
}

function send(path: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  return fetch(path, { ...options, headers, credentials: "include" });
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
  schema?: z.ZodType<T>
): Promise<T> {
  let res = await send(path, options);

  // Access token habis (401): tukar refresh token sekali lalu ulangi permintaan.
  const canRefresh = !NO_REFRESH_PREFIXES.some((p) => path.startsWith(p));
  if (res.status === 401 && canRefresh && (await refreshSession())) {
    res = await send(path, options);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { msg?: string }).msg || `Request gagal (${res.status})`;
    throw new Error(message);
  }
  return schema ? schema.parse(data) : (data as T);
}

export const useMeQuery = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: async () =>
      fromMeResponse(await apiFetch("/api/auth/me", {}, MeResponseDtoSchema)),
  });

export const useDashboardQuery = () =>
  useQuery({
    queryKey: ["dashboard"],
    queryFn: async () =>
      fromDashboardResponse(
        await apiFetch("/api/dashboard", {}, DashboardResponseDtoSchema),
      ),
  });

export const useAttendanceQuery = () =>
  useQuery({
    queryKey: ["attendance"],
    queryFn: async (): Promise<AttendanceRecord[]> =>
      fromAttendanceListResponse(
        await apiFetch("/api/riwayat-kehadiran", {}, AttendanceListResponseDtoSchema),
      ),
  });

export const useTasksQuery = () =>
  useQuery({
    queryKey: ["tasks"],
    queryFn: async (): Promise<Task[]> =>
      fromTaskListResponse(await apiFetch("/api/tasks", {}, TaskListResponseDtoSchema)),
  });

export const useAdminsQuery = () =>
  useQuery({
    queryKey: ["admins"],
    queryFn: async (): Promise<User[]> =>
      fromAdminListResponse(
        await apiFetch("/api/kelola-admin", {}, AdminListResponseDtoSchema),
      ),
  });

export const useSupportTicketsQuery = () =>
  useQuery({
    queryKey: ["support-tickets"],
    queryFn: async (): Promise<SupportTicket[]> =>
      fromSupportListResponse(
        await apiFetch("/api/riwayat-bantuan", {}, SupportListResponseDtoSchema),
      ),
  });

export const useProfileQuery = () =>
  useQuery({
    queryKey: ["profile"],
    queryFn: async () =>
      fromMeResponse(await apiFetch("/api/profiles", {}, MeResponseDtoSchema)),
  });
