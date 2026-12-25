"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchDashboard } from "../../lib/api";
import type { User } from "../../models";

interface UserNameSelectProps {
  id?: string;
  name?: string;
  value: string;
  placeholder: string;
  ariaLabel?: string;
  enabled?: boolean;
  className?: string;
  onChange: (email: string, user: User | null) => void;
}

/**
 * Dropdown `<select>` user yang hanya menampilkan Nama (`u.name`) di UI,
 * namun tetap mengembalikan `email` sebagai `value` / payload.
 */
export default function UserNameSelect({
  id,
  name,
  value,
  placeholder,
  ariaLabel,
  enabled = true,
  className,
  onChange,
}: UserNameSelectProps) {
  const usersQuery = useQuery({
    queryKey: ["users", "select-options"],
    queryFn: () => fetchDashboard("scope=all&per_page=100"),
    enabled,
  });

  const users = usersQuery.data?.interns ?? [];

  return (
    <select
      id={id}
      name={name}
      value={value}
      aria-label={ariaLabel ?? placeholder}
      onChange={(e) => {
        const chosenEmail = e.target.value;
        const found = users.find((u) => u.email === chosenEmail) ?? null;
        onChange(chosenEmail, found);
      }}
      className={
        className ??
        "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#ff66c4] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      }
    >
      <option value="">{placeholder}</option>
      {users.map((u) => (
        <option key={u.id} value={u.email}>
          {u.name}
        </option>
      ))}
    </select>
  );
}

