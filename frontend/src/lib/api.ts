import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  ActivityListResponseDtoSchema,
  fromActivityListResponse,
} from "../dto/activity";
import {
  AttendanceListResponseDtoSchema,
  fromAttendanceListResponse,
  type DeleteAttendanceRequestDto,
  type UpdateAttendanceRequestDto,
} from "../dto/attendance";
import { type ChangePasswordRequestDto } from "../dto/auth/change-password";
import {
  ForgetResponseDtoSchema,
  fromForgetResponse,
  type ForgetRequestDto,
  type OtpRequestDto,
} from "../dto/auth/forget";
import { MeResponseDtoSchema, fromMeResponse } from "../dto/auth/session";
import {
  SignInResponseDtoSchema,
  fromSignInResponse,
  type SignInRequestDto,
} from "../dto/auth/sign-in";
import { ApiMessageDtoSchema, fromApiMessage } from "../dto/common";
import {
  DashboardResponseDtoSchema,
  fromDashboardResponse,
  type AdminAddUserRequestDto,
  type AdminEditUserRequestDto,
} from "../dto/dashboard";
import {
  FaceListResponseDtoSchema,
  fromFaceListResponse,
} from "../dto/profile";
import {
  RbacCatalogDtoSchema,
  UserPermissionsDtoSchema,
  type OverrideItemDto,
} from "../dto/rbac";
import {
  AskResponseDtoSchema,
  SupportListResponseDtoSchema,
  fromAskResponse,
  fromSupportListResponse,
  type AskRequestDto,
  type UpdateTicketStatusRequestDto,
} from "../dto/support";
import {
  TaskListResponseDtoSchema,
  TaskWorkflowResponseDtoSchema,
  fromTaskListResponse,
  type AddTaskRequestDto,
  type DeleteTaskRequestDto,
  type SubmitTaskRequestDto,
  type UpdateTaskRequestDto,
} from "../dto/tasks";
import type { ActivityEntityType } from "../models";
import { useAppStore } from "../store/useAppStore";

/** Endpoint yang tidak memicu refresh otomatis (kegagalan login bukan karena sesi habis). */
const NO_REFRESH_PREFIXES = [
  "/api/auth/sign-in",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/forget",
];

let inflightRefresh: Promise<boolean> | null = null;

/** Penanda untuk AppToaster: tampilkan toast "sesi berakhir" di halaman login setelah redirect. */
export const SESSION_EXPIRED_FLAG = "session-expired";
let redirecting = false;

/**
 * Sesi habis (401 setelah refresh gagal): langsung ke halaman login tanpa menunggu render/proses
 * lain. Halaman publik (landing, sign-in) tidak dialihkan agar tidak berputar.
 */
function redirectToSignIn() {
  if (typeof window === "undefined" || redirecting) return;
  const path = window.location.pathname;
  if (path === "/" || path.startsWith("/sign-in")) return;
  redirecting = true;
  sessionStorage.setItem(SESSION_EXPIRED_FLAG, "1");
  window.location.replace("/sign-in");
}

function readCSRFCookie(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|; )csrf_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : "";
}

/** Membaca bahasa aktif (`X-Lang`) dan token CSRF cookie (`X-CSRF-Token`) untuk disinkronkan ke backend. */
export function withLocaleHeader(init?: HeadersInit, method = "GET"): Headers {
  const headers = new Headers(init);
  if (!headers.has("X-Lang")) {
    const lang = useAppStore.getState().language || "id";
    headers.set("X-Lang", lang);
  }
  const upper = method.toUpperCase();
  if (upper !== "GET" && upper !== "HEAD" && upper !== "OPTIONS" && !headers.has("X-CSRF-Token")) {
    const csrf = readCSRFCookie();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }
  return headers;
}

/**
 * Menukar refresh token (cookie HttpOnly) menjadi access token baru.
 * Panggilan paralel berbagi satu permintaan yang sama.
 */
export function refreshSession(): Promise<boolean> {
  if (!inflightRefresh) {
    inflightRefresh = fetch("/api/auth/refresh", {
      method: "POST",
      headers: withLocaleHeader(undefined, "POST"),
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
  const headers = withLocaleHeader(options.headers, options.method ?? "GET");
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  return fetch(path, { ...options, headers, credentials: "include" });
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
  schema?: z.ZodType<T>,
): Promise<T> {
  let res = await send(path, options);

  // Access token habis (401): tukar refresh token sekali lalu ulangi permintaan.
  const canRefresh = !NO_REFRESH_PREFIXES.some((p) => path.startsWith(p));
  if (res.status === 401 && canRefresh && (await refreshSession())) {
    res = await send(path, options);
  }

  // Cek status auth lebih dulu, sebelum membaca body atau memproses hasil.
  if (res.status === 401 && canRefresh) {
    redirectToSignIn();
    throw new Error("Sesi berakhir");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { msg?: string }).msg || `Request gagal (${res.status})`;
    throw new Error(message);
  }
  return schema ? schema.parse(data) : (data as T);
}

const jsonPost = <T>(path: string, body?: unknown, schema?: z.ZodType<T>) =>
  apiFetch(
    path,
    {
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    schema,
  );

const postMessage = async (path: string, body?: unknown) =>
  fromApiMessage(await jsonPost(path, body, ApiMessageDtoSchema));

const listPath = (path: string, qs: string) => (qs ? `${path}?${qs}` : path);

// ========================
// Auth & Session API
// ========================

export const signIn = async (payload: SignInRequestDto) =>
  fromSignInResponse(await jsonPost("/api/auth/sign-in", payload, SignInResponseDtoSchema));

export const logoutSession = () => apiFetch("/api/auth/logout", { method: "POST" });

export const requestPasswordResetOtp = async (payload: ForgetRequestDto) =>
  fromForgetResponse(await jsonPost("/api/auth/forget", payload, ForgetResponseDtoSchema));

export const submitPasswordReset = (payload: OtpRequestDto) =>
  postMessage("/api/auth/forget/otp", payload);

export const changePassword = (payload: ChangePasswordRequestDto) =>
  postMessage("/api/auth/change-password", payload);

export const useMeQuery = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: async () =>
      fromMeResponse(await apiFetch("/api/auth/me", {}, MeResponseDtoSchema)),
  });

// ========================
// Dashboard & Users API
// ========================

export const fetchDashboard = async (qs = "") =>
  fromDashboardResponse(await apiFetch(listPath("/api/dashboard", qs), {}, DashboardResponseDtoSchema));

export const fetchDepartments = async (): Promise<string[]> =>
  (await apiFetch("/api/dashboard/departments", {}, z.object({ items: z.array(z.string()) }))).items;

export const DayStatSchema = z.object({
  date: z.string(),
  hadir: z.number(),
  telat: z.number(),
  tidak_hadir: z.number(),
  libur: z.number(),
});

export const DashboardStatsSchema = z.object({
  staff_total: z.number(),
  days: z.array(DayStatSchema),
  totals: z.object({ hadir: z.number(), telat: z.number(), tidak_hadir: z.number(), libur: z.number() }),
  latest: DayStatSchema.nullable(),
});

export type DashboardStats = z.infer<typeof DashboardStatsSchema>;

export const fetchDashboardStats = (qs = "") =>
  apiFetch(listPath("/api/dashboard/stats", qs), {}, DashboardStatsSchema);

export const submitDashboardAttendance = async (payload: FormData) =>
  fromApiMessage(
    await apiFetch("/api/dashboard/absen", { method: "POST", body: payload }, ApiMessageDtoSchema),
  );

export const adminAddUser = (payload: AdminAddUserRequestDto) =>
  postMessage("/api/dashboard/admin/add", payload);

export const adminEditUser = (payload: AdminEditUserRequestDto) =>
  postMessage("/api/dashboard/admin/edit", payload);

export const adminDeleteUser = (id: string) =>
  postMessage(`/api/dashboard/admin/delete/${encodeURIComponent(id)}`);

export const adminBulkDeleteUsers = (ids: string[]) =>
  postMessage("/api/dashboard/admin/bulk-delete", { ids });

// ========================
// Attendance History API
// ========================

export const fetchAttendance = async (qs = "") => {
  const dto = await apiFetch(listPath("/api/riwayat-kehadiran", qs), {}, AttendanceListResponseDtoSchema);
  return { items: fromAttendanceListResponse(dto), total: dto.total };
};

export const updateAttendanceStatus = (payload: UpdateAttendanceRequestDto) =>
  jsonPost("/api/riwayat-kehadiran/edit", payload, ApiMessageDtoSchema);

export const deleteAttendance = (payload: DeleteAttendanceRequestDto) =>
  jsonPost("/api/riwayat-kehadiran/delete", payload, ApiMessageDtoSchema);

export const bulkDeleteAttendance = (ids: string[]) =>
  jsonPost("/api/riwayat-kehadiran/bulk-delete", { ids }, ApiMessageDtoSchema);

// ========================
// Tasks & Workflow API
// ========================

export const fetchTasks = async (qs = "") => {
  const dto = await apiFetch(listPath("/api/tasks", qs), {}, TaskListResponseDtoSchema);
  return { items: fromTaskListResponse(dto), total: dto.total };
};

export const addTask = (payload: AddTaskRequestDto) =>
  postMessage("/api/tasks/add", payload);

export const editTask = (payload: UpdateTaskRequestDto) =>
  jsonPost("/api/tasks/edit", payload, ApiMessageDtoSchema);

export const advanceTaskStage = (payload: { id: string }) =>
  jsonPost("/api/tasks/advance", payload, TaskWorkflowResponseDtoSchema);

export const deleteTask = (payload: DeleteTaskRequestDto) =>
  jsonPost("/api/tasks/delete", payload, ApiMessageDtoSchema);

export const bulkDeleteTasks = (ids: string[]) =>
  jsonPost("/api/tasks/bulk-delete", { ids }, ApiMessageDtoSchema);

export const submitTaskProgress = (payload: SubmitTaskRequestDto) =>
  postMessage("/api/tasks/user/update", payload);

// ========================
// Support / FAQ API
// ========================

export const submitSupportAsk = async (payload: AskRequestDto) =>
  fromAskResponse(await jsonPost("/api/ask", payload, AskResponseDtoSchema));

export const fetchSupportTickets = async (qs = "") => {
  const dto = await apiFetch(listPath("/api/riwayat-bantuan", qs), {}, SupportListResponseDtoSchema);
  return { items: fromSupportListResponse(dto), total: dto.total };
};

export const updateSupportStatus = (payload: UpdateTicketStatusRequestDto) =>
  jsonPost("/api/update-status-bantuan", payload, ApiMessageDtoSchema);

// ========================
// Profile, Face & Upload API
// ========================

export const useProfileQuery = () =>
  useQuery({
    queryKey: ["profile"],
    queryFn: async () =>
      fromMeResponse(await apiFetch("/api/profiles", {}, MeResponseDtoSchema)),
  });

export const updateProfile = async (payload: FormData) =>
  fromApiMessage(await apiFetch("/api/profiles", { method: "POST", body: payload }, ApiMessageDtoSchema));

export const useProfileFacesQuery = (userId?: string) =>
  useQuery({
    queryKey: ["profile", "faces", userId ?? "me"],
    queryFn: async () => {
      const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
      return fromFaceListResponse(
        await apiFetch(`/api/profiles/faces${qs}`, {}, FaceListResponseDtoSchema),
      );
    },
  });

export const enrollProfileFace = async (payload: FormData) =>
  fromApiMessage(await apiFetch("/api/profiles/face", { method: "POST", body: payload }, ApiMessageDtoSchema));

export const deleteProfileFace = async (faceId: string, userId?: string) => {
  const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
  return fromApiMessage(
    await apiFetch(
      `/api/profiles/face/${encodeURIComponent(faceId)}${qs}`,
      { method: "DELETE" },
      ApiMessageDtoSchema,
    ),
  );
};

export const uploadDocumentFile = async (body: FormData): Promise<string> => {
  const res = await apiFetch("/api/uploads/document", { method: "POST", body }, z.object({ url: z.string() }));
  return res.url;
};

// ========================
// RBAC API
// ========================

const MyPermissionsSchema = z.object({
  result: z.string(),
  permissions: z.array(z.string()),
});

export const fetchMyPermissions = async (): Promise<Set<string>> => {
  const res = await apiFetch("/api/rbac/me/permissions", {}, MyPermissionsSchema);
  return new Set(res.permissions);
};

export const fetchRbacCatalog = () =>
  apiFetch("/api/rbac/catalog", {}, RbacCatalogDtoSchema);

export const saveRolePermissions = (roleId: string, permissions: string[]) =>
  jsonPost(`/api/rbac/roles/${encodeURIComponent(roleId)}/permissions`, { permissions }, ApiMessageDtoSchema);

export const fetchUserPermissions = (userId: string) =>
  apiFetch(`/api/rbac/users/${encodeURIComponent(userId)}/permissions`, {}, UserPermissionsDtoSchema);

export const saveUserOverrides = (userId: string, overrides: OverrideItemDto[]) =>
  jsonPost(`/api/rbac/users/${encodeURIComponent(userId)}/permissions`, { overrides }, ApiMessageDtoSchema);

// ========================
// Notifications & System API
// ========================

const NotificationSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  read: z.boolean(),
  created_at: z.string(),
});

const NotificationListSchema = z.object({
  result: z.string(),
  items: z.array(NotificationSchema),
  unread: z.number(),
});

export type AppNotification = z.infer<typeof NotificationSchema>;

export const fetchNotifications = () =>
  apiFetch("/api/notifications", {}, NotificationListSchema);

export const markNotificationRead = (id: string) =>
  apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });

export const markAllNotificationsRead = () =>
  apiFetch("/api/notifications/read-all", { method: "POST" });

const SendNotificationResponseSchema = z.object({
  result: z.string(),
  msg: z.string().optional(),
  queued: z.number().optional(),
});

export const sendNotification = (payload: { emails: string[]; title: string; body: string }) =>
  jsonPost("/api/notifications", payload, SendNotificationResponseSchema);

const CronResponseSchema = z.object({
  result: z.string(),
  marked_absent: z.number(),
});

const HealthResponseSchema = z.object({
  result: z.string().optional(),
  status: z.string().optional(),
});

export const fetchSystemHealth = () =>
  apiFetch("/api/health", {}, HealthResponseSchema);

export const runCronTask = () =>
  apiFetch("/api/cron_task", {}, CronResponseSchema);

// ========================
// Activity Timeline API
// ========================

export const fetchActivityTimeline = async (entityType: ActivityEntityType, entityId: string) =>
  fromActivityListResponse(
    await apiFetch(
      `/api/activity/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
      {},
      ActivityListResponseDtoSchema,
    ),
  );

export const useActivityTimelineQuery = (
  entityType: ActivityEntityType,
  entityId: string,
  enabled = true,
) =>
  useQuery({
    queryKey: ["activity-timeline", entityType, entityId],
    queryFn: () => fetchActivityTimeline(entityType, entityId),
    enabled: enabled && Boolean(entityType && entityId),
  });
