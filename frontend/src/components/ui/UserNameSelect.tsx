"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchDashboard } from "../../lib/api";
import type { UserNameSelectProps } from "../../types/components/ui/UserNameSelect";
import SelectField from "./SelectField";

/**
 * Dropdown user yang hanya menampilkan Nama (`u.name`) di UI,
 * namun tetap mengembalikan `email` sebagai `value` / payload.
 */
export default function UserNameSelect({
  id,
  name,
  value,
  placeholder,
  ariaLabel,
  describedBy,
  hasError = false,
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
    <SelectField
      id={id}
      name={name}
      value={value}
      hasError={hasError}
      aria-label={ariaLabel ?? placeholder}
      aria-describedby={describedBy}
      className={className}
      onChange={(e) => {
        const chosenEmail = e.target.value;
        const found = users.find((u) => u.email === chosenEmail) ?? null;
        onChange(chosenEmail, found);
      }}
    >
      <option value="">{placeholder}</option>
      {users.map((u) => (
        <option key={u.id} value={u.email}>
          {u.name}
        </option>
      ))}
    </SelectField>
  );
}
