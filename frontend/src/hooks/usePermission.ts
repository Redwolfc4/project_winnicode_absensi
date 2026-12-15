"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch } from "../lib/api";

const MyPermissionsSchema = z.object({
  result: z.string(),
  permissions: z.array(z.string()),
});

/** Permission efektif akun yang sedang login (gabungan role + override personal). */
export function useMyPermissions() {
  return useQuery({
    queryKey: ["rbac", "me"],
    queryFn: async () => {
      const res = await apiFetch("/api/rbac/me/permissions", {}, MyPermissionsSchema);
      return new Set(res.permissions);
    },
    staleTime: 60_000,
  });
}

/**
 * Cek satu permission di client, contoh: `const { allowed } = usePermission("users.manage")`.
 * Ini hanya untuk tampilan. Keputusan akhir selalu dibuat backend.
 */
export function usePermission(key: string) {
  const { data, isLoading } = useMyPermissions();
  return { allowed: data?.has(key) ?? false, loading: isLoading };
}
