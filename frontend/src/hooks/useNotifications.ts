"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from "../lib/api";

export type { AppNotification };

const KEY = ["notifications"];

/**
 * Daftar notifikasi. Subscriber: stream SSE memicu refresh saat ada notifikasi baru;
 * polling 60 detik tetap berjalan sebagai cadangan bila stream gagal (mis. Redis mati).
 */
export function useNotifications() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: fetchNotifications,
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
    mutationFn: markNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
