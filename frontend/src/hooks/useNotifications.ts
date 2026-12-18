"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch } from "../lib/api";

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

const KEY = ["notifications"];

/**
 * Daftar notifikasi. Subscriber: stream SSE memicu refresh saat ada notifikasi baru;
 * polling 60 detik tetap berjalan sebagai cadangan bila stream gagal (mis. Redis mati).
 */
export function useNotifications() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => apiFetch("/api/notifications", {}, NotificationListSchema),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const source = new EventSource("/api/notifications/stream");
    source.addEventListener("notification", () => {
      queryClient.invalidateQueries({ queryKey: KEY });
    });
    return () => source.close();
  }, [queryClient]);

  return query;
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { silent: true }, // tandai-dibaca: tanpa toast
    mutationFn: (id: string) => apiFetch(`/api/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: () => apiFetch("/api/notifications/read-all", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
