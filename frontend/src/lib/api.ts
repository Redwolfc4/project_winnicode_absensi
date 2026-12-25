import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  ActivityListResponseDtoSchema,
  fromActivityListResponse,
} from "../dto/activity";
import {
  AttendanceListResponseDtoSchema,
  fromAttendanceListResponse,
} from "../dto/attendance";
import {
  FaceListResponseDtoSchema,
  fromFaceListResponse,
} from "../dto/profile";
import type { ActivityEntityType } from "../models";
import { MeResponseDtoSchema, fromMeResponse } from "../dto/auth/session";
import { DashboardResponseDtoSchema, fromDashboardResponse } from "../dto/dashboard";
import { SupportListResponseDtoSchema, fromSupportListResponse } from "../dto/support";
import { TaskListResponseDtoSchema, fromTaskListResponse } from "../dto/tasks";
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
  schema?: z.ZodType<T>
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

export const useMeQuery = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: async () =>
      fromMeResponse(await apiFetch("/api/auth/me", {}, MeResponseDtoSchema)),
  });

/** Daftar server-side: `qs` berisi q/filter/sort/page/per_page (lihat `useServerTable`). */
const listPath = (path: string, qs: string) => (qs ? `${path}?${qs}` : path);

export const fetchDashboard = async (qs = "") =>
  fromDashboardResponse(await apiFetch(listPath("/api/dashboard", qs), {}, DashboardResponseDtoSchema));

export const fetchAttendance = async (qs = "") => {
  const dto = await apiFetch(listPath("/api/riwayat-kehadiran", qs), {}, AttendanceListResponseDtoSchema);
  return { items: fromAttendanceListResponse(dto), total: dto.total };
};

export const fetchDepartments = async (): Promise<string[]> =>
  (await apiFetch("/api/dashboard/departments", {}, z.object({ items: z.array(z.string()) }))).items;

export const fetchTasks = async (qs = "") => {
  const dto = await apiFetch(listPath("/api/tasks", qs), {}, TaskListResponseDtoSchema);
  return { items: fromTaskListResponse(dto), total: dto.total };
};

export const fetchSupportTickets = async (qs = "") => {
  const dto = await apiFetch(listPath("/api/riwayat-bantuan", qs), {}, SupportListResponseDtoSchema);
  return { items: fromSupportListResponse(dto), total: dto.total };
};

export const useProfileQuery = () =>
  useQuery({
    queryKey: ["profile"],
    queryFn: async () =>
      fromMeResponse(await apiFetch("/api/profiles", {}, MeResponseDtoSchema)),
  });

export const useProfileFacesQuery = () =>
  useQuery({
    queryKey: ["profile", "faces"],
    queryFn: async () =>
      fromFaceListResponse(
        await apiFetch("/api/profiles/faces", {}, FaceListResponseDtoSchema),
      ),
  });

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
