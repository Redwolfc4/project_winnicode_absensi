"use client";

import type { ReactNode } from "react";
import { usePermission } from "../../hooks/usePermission";

interface RequirePermissionProps {
  permission: string;
  children: ReactNode;
  /** Ditampilkan jika akun tidak memiliki permission. */
  fallback?: ReactNode;
}

/** Guard untuk bagian halaman atau halaman penuh berdasarkan permission. */
export default function RequirePermission({ permission, children, fallback }: RequirePermissionProps) {
  const { allowed, loading } = usePermission(permission);
  if (loading) return null;
  if (!allowed) {
    return (
      fallback ?? (
        <p role="alert" className="p-6 text-sm text-slate-600 dark:text-slate-300">
          Anda tidak memiliki akses ke halaman ini.
        </p>
      )
    );
  }
  return <>{children}</>;
}
