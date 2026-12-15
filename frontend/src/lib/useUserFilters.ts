"use client";

import { useQuery } from "@tanstack/react-query";
import { getDictionary } from "../languages";
import type { FilterConfig } from "../types/components/ui/table";
import { fetchDepartments } from "./api";
import { useLanguage } from "./useLanguage";

/** Filter peran (jobs) + departemen untuk tabel akun; opsi departemen diambil dari database. */
export function useUserFilters(
  values: Record<string, string>,
  jobOptions: string[],
  enabled = true,
): FilterConfig[] {
  const t = getDictionary(useLanguage()).table;
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: fetchDepartments,
    enabled,
    staleTime: 60_000,
  });
  return [
    {
      key: "jobs",
      icon: "role",
      label: t.filterRole,
      value: values.jobs ?? "",
      options: jobOptions.map((v) => ({ value: v, label: v })),
    },
    {
      key: "department",
      icon: "department",
      label: t.filterDepartment,
      value: values.department ?? "",
      options: (departments.data ?? []).map((v) => ({ value: v, label: v })),
    },
  ];
}
