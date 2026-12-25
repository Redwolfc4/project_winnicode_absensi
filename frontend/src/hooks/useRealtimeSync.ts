"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

const RealtimeEventSchema = z.object({
  type: z.string(),
  entity_type: z.string().optional(),
  entity_id: z.string().optional(),
  action: z.string().optional(),
});

const RETRY_MS = 4000;

/**
 * Menghubungkan klien terautentikasi ke WebSocket `/api/ws` untuk menyinkronkan perubahan
 * entitas (tasks, absen_magang, faq, users), timeline aktivitas, RBAC, dan notifikasi secara real-time.
 */
export function useRealtimeSync(enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const invalidate = (key: readonly unknown[]) => {
      void queryClient.invalidateQueries({ queryKey: [...key] });
    };

    const handleEvent = (raw: unknown) => {
      const parsed = RealtimeEventSchema.safeParse(raw);
      if (!parsed.success) return;
      const ev = parsed.data;

      if (ev.type === "notification") {
        invalidate(["notifications"]);
        return;
      }

      if (ev.type === "rbac_changed") {
        invalidate(["rbac"]);
        invalidate(["me"]);
        return;
      }

      if (ev.type === "entity_changed") {
        switch (ev.entity_type) {
          case "tasks":
            invalidate(["tasks"]);
            if (ev.entity_id) {
              invalidate(["activity-timeline", "tasks", ev.entity_id]);
            } else {
              invalidate(["activity-timeline", "tasks"]);
            }
            break;
          case "absen_magang":
            invalidate(["attendance"]);
            invalidate(["dashboard"]);
            if (ev.entity_id) {
              invalidate(["activity-timeline", "absen_magang", ev.entity_id]);
            } else {
              invalidate(["activity-timeline", "absen_magang"]);
            }
            break;
          case "faq":
            invalidate(["support-tickets"]);
            if (ev.entity_id) {
              invalidate(["activity-timeline", "faq", ev.entity_id]);
            } else {
              invalidate(["activity-timeline", "faq"]);
            }
            break;
          case "users":
            invalidate(["users"]);
            invalidate(["dashboard"]);
            invalidate(["departments"]);
            invalidate(["me"]);
            invalidate(["profile"]);
            if (ev.entity_id) {
              invalidate(["activity-timeline", "users", ev.entity_id]);
            } else {
              invalidate(["activity-timeline", "users"]);
            }
            break;
        }
      }
    };

    const connect = () => {
      if (closed) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${proto}//${location.host}/api/ws`);
      socket.onmessage = (e) => {
        try {
          handleEvent(JSON.parse(String(e.data)));
        } catch {
          /* abaikan frame tidak valid */
        }
      };
      socket.onclose = () => {
        if (closed) return;
        retryTimer = setTimeout(connect, RETRY_MS);
      };
    };

    connect();

    return () => {
      closed = true;
      clearTimeout(retryTimer);
      socket?.close();
    };
  }, [enabled, queryClient]);
}

