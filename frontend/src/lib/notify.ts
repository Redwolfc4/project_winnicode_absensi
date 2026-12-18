import { toast } from "./toast";
import { getDictionary } from "../languages";
import { useAppStore } from "../store/useAppStore";

declare module "@tanstack/react-query" {
  interface Register {
    /** `silent: true` = mutation mengatur umpan baliknya sendiri (mis. login, chat). */
    mutationMeta: { silent?: boolean };
  }
}

const dict = () => getDictionary(useAppStore.getState().language).common;

/** Pesan server (`message` dari DTO yang sudah dipetakan, atau `msg` dari DTO mentah). */
function serverMessage(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const d = data as { message?: unknown; msg?: unknown };
  const text = typeof d.message === "string" ? d.message : typeof d.msg === "string" ? d.msg : "";
  return text.trim() || undefined;
}

/** Toast hijau untuk CUD yang berhasil; pesan dari server, atau teks umum bila server tidak mengirim. */
export const notifySuccess = (data: unknown) => toast.success(serverMessage(data) ?? dict().success);

/** Toast merah untuk CUD yang gagal (validasi, hak akses, jaringan). */
export const notifyError = (error: unknown) =>
  toast.error(error instanceof Error && error.message ? error.message : dict().failed);
