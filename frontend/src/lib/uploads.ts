import { z } from "zod";
import { apiFetch } from "./api";

export const DOCUMENT_URL_PREFIX = "/api/uploads/document/";
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

/** Validasi cepat di browser (server tetap memeriksa isi file). Mengembalikan kunci pesan error atau null. */
export function validateDocument(file: File): "fileType" | "fileSize" | null {
  if (!ALLOWED.includes(file.type)) return "fileType";
  if (file.size > MAX_BYTES) return "fileSize";
  return null;
}

/** Unggah ke bucket dokumen MinIO; hasilnya URL yang disimpan sebagai nilai field. */
export async function uploadDocument(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const res = await apiFetch("/api/uploads/document", { method: "POST", body }, z.object({ url: z.string() }));
  return res.url;
}
