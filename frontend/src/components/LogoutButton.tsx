"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getDictionary } from "../languages";
import { apiFetch } from "../lib/api";
import { useLanguage } from "../lib/useLanguage";
import ConfirmModal from "./ui/ConfirmModal";

interface LogoutButtonProps {
  userName?: string | null;
  className?: string;
}

/** Tombol Keluar dengan dialog konfirmasi dan pembersihan cache sesi secara konsisten. */
export default function LogoutButton({ userName, className }: LogoutButtonProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const dict = getDictionary(useLanguage());

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Abaikan error jaringan saat logout agar sesi client tetap dibersihkan.
    }
    queryClient.clear();
    router.push("/sign-in");
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        type="button"
        className={
          className ??
          "rounded-xl bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/60"
        }
      >
        {dict.shell.logout}
      </button>
      <ConfirmModal
        open={open}
        title={dict.shell.confirmLogoutTitle}
        message={dict.shell.confirmLogoutBody.replace("{name}", userName ?? "")}
        confirmLabel={dict.shell.logout}
        confirmVariant="primary"
        onClose={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          void handleLogout();
        }}
      />
    </>
  );
}

