import { z } from "zod";
import type { FaceTemplate } from "../models";

/** Batas dan aturan dicerminkan oleh `domain::profile` di backend (backend tetap sumber kebenaran). */
export const PROFILE_LIMITS = {
  nameMax: 100,
  schoolMax: 100,
  addressMax: 255,
  nikLength: 16,
  phoneMin: 8,
  phoneMax: 15,
  photoMaxBytes: 2 * 1024 * 1024,
} as const;

export const PHOTO_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Teks bebas: di-trim, dibatasi panjangnya, tanpa karakter kontrol (kecuali baris baru) dan tanpa < >. */
const plainText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} maksimal ${max} karakter`)
    .refine((v) => !/[\u0000-\u0009\u000B-\u001F\u007F<>]/.test(v), `${label} mengandung karakter yang tidak diizinkan`);

export const ProfileFormSchema = z.object({
  name: plainText("Nama", PROFILE_LIMITS.nameMax).min(1, "Nama wajib diisi"),
  nik: z.string().trim().regex(/^\d{16}$/, "NIK wajib 16 digit angka"),
  phone: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${PROFILE_LIMITS.phoneMin},${PROFILE_LIMITS.phoneMax}}$`), `No. HP wajib ${PROFILE_LIMITS.phoneMin}-${PROFILE_LIMITS.phoneMax} digit angka`),
  school: plainText("Asal sekolah / univ", PROFILE_LIMITS.schoolMax).min(1, "Asal sekolah / univ wajib diisi"),
  address: plainText("Alamat", PROFILE_LIMITS.addressMax).min(1, "Alamat wajib diisi"),
});
import type { FaceListResponseDto, ProfileForm } from "../types/dto/profile";
export type { ProfileForm };

/** Foto profil: tipe dan ukuran dicek sebelum dikirim (server memeriksa ulang dari isi file). */
export const ProfilePhotoSchema = z
  .instanceof(File)
  .refine((f) => (PHOTO_MIME_TYPES as readonly string[]).includes(f.type), "Format foto harus PNG, JPG, atau WEBP")
  .refine((f) => f.size > 0 && f.size <= PROFILE_LIMITS.photoMaxBytes, "Ukuran foto maksimal 2 MB");

/** Satu body multipart untuk satu kali submit: teks dan (opsional) foto baru. */
export const toUpdateProfileFormData = (form: ProfileForm, photo: File | null): FormData => {
  const body = new FormData();
  body.append("nama", form.name);
  body.append("nik", form.nik);
  body.append("no_hp", form.phone);
  body.append("alamat", form.address);
  body.append("asal_sekolah", form.school);
  if (photo) body.append("image", photo);
  return body;
};

export const FaceTemplateDtoSchema = z.object({
  id: z.string(),
  label: z.string().default(""),
  photo_url: z.string().default(""),
  created_at: z.string(),
});

export const FaceListResponseDtoSchema = z.object({
  result: z.string().optional(),
  items: z.array(FaceTemplateDtoSchema).default([]),
  max_faces: z.number().default(1),
});

export type { FaceListResponseDto };

export const fromFaceListResponse = (
  dto: FaceListResponseDto,
): { items: FaceTemplate[]; maxFaces: number } => ({
  items: dto.items.map((item) => ({
    id: item.id,
    label: item.label,
    photoUrl: item.photo_url,
    createdAt: item.created_at,
  })),
  maxFaces: dto.max_faces,
});

export const toEnrollFaceFormData = (
  descriptor: number[],
  photo: File | null,
  label?: string,
  userId?: string,
): FormData => {
  const body = new FormData();
  body.append("descriptor", JSON.stringify(descriptor));
  body.append("consent", "true");
  if (label?.trim()) body.append("label", label.trim());
  if (userId?.trim()) body.append("user_id", userId.trim());
  if (photo) body.append("photo", photo);
  return body;
};
