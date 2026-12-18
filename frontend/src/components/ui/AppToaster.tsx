"use client";

import { useEffect } from "react";
import { getDictionary } from "../../languages";
import { SESSION_EXPIRED_FLAG } from "../../lib/api";
import { toast, useToastStore } from "../../lib/toast";
import { useLanguage } from "../../lib/useLanguage";
import Toast from "./Toast";

/** Tumpukan toast global (kanan bawah). Dipasang sekali di layout. */
export default function AppToaster() {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);
  const message = getDictionary(useLanguage()).forms.sessionExpired;

  // Setelah redirect paksa karena sesi habis, beri tahu pengguna di halaman login.
  useEffect(() => {
    if (sessionStorage.getItem(SESSION_EXPIRED_FLAG)) {
      sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
      toast.warning(message);
    }
  }, [message]);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
      {items.map((item) => (
        <Toast key={item.id} item={item} onDismiss={dismiss} />
      ))}
    </div>
  );
}
