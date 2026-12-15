"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { apiFetch } from "./api";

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

export interface DashboardStatsParams {
  start?: string;
  end?: string;
  q?: string;
  jobs?: string;
  department?: string;
}

const RETRY_MS = 5000;
const FALLBACK_POLL_MS = 15000;

/**
 * Statistik dashboard secara langsung lewat WebSocket. Bila soket tidak tersambung, data tetap
 * diambil lewat REST berkala dan soket dicoba lagi. `onChange` dipanggil saat server mengirim data baru
 * (mis. untuk menyegarkan tabel).
 */
export function useDashboardStats(enabled: boolean, params: DashboardStatsParams, onChange?: () => void) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [live, setLive] = useState(false);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) p.set(k, v);
    }
    return p.toString();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.start, params.end, params.q, params.jobs, params.department]);

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let closed = false;
    let first = true;

    const apply = (raw: unknown) => {
      const parsed = DashboardStatsSchema.safeParse(raw);
      if (!parsed.success) return;
      setStats(parsed.data);
      if (!first) onChangeRef.current?.();
      first = false;
    };

    const fetchOnce = () =>
      apiFetch(`/api/dashboard/stats${qs ? `?${qs}` : ""}`, {}, DashboardStatsSchema).then(
        (d) => apply(d),
        () => undefined,
      );

    const connect = () => {
      if (closed) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${proto}//${location.host}/api/dashboard/ws${qs ? `?${qs}` : ""}`);
      socket.onopen = () => {
        setLive(true);
        clearInterval(poll);
        poll = undefined;
      };
      socket.onmessage = (e) => {
        try {
          apply(JSON.parse(String(e.data)));
        } catch {
          /* pesan rusak diabaikan */
        }
      };
      socket.onclose = () => {
        setLive(false);
        if (closed) return;
        poll ??= setInterval(() => void fetchOnce(), FALLBACK_POLL_MS);
        void fetchOnce();
        retry = setTimeout(connect, RETRY_MS);
      };
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(poll);
      socket?.close();
    };
  }, [enabled, qs]);

  return { stats, live };
}
