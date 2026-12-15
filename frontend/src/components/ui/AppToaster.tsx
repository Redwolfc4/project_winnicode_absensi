"use client";

import { Toaster } from "sonner";
import { useAppStore } from "../../store/useAppStore";

/** Global Sonner toaster: bottom-right, success/warning/error variants with messages, follows the app theme. */
export default function AppToaster() {
  const theme = useAppStore((s) => s.theme);
  return (
    <Toaster
      position="bottom-right"
      richColors
      closeButton
      theme={theme}
      toastOptions={{ duration: 4000 }}
    />
  );
}
