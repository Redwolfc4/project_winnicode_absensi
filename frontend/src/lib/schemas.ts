import { z } from "zod";
import type { FieldErrors, PasswordRuleId } from "../types/lib/schemas";

export type {
  AbsenRecord,
  AskPayload,
  ChangePasswordPayload,
  FaqItem,
  FieldErrors,
  ForgetRequestPayload,
  PasswordRuleId,
  ResetPasswordPayload,
  SignInPayload,
  SignUpPayload,
  TaskItem,
  UserPublic,
} from "../types/lib/schemas";

/** Single source of truth for password rules — shared by Zod validation, the live checklist UI, and mirrored by `validate_password_policy` in absensi-core. */
export const PASSWORD_RULES = [
  { id: "length", test: (pw: string) => pw.length >= 8 },
  { id: "uppercase", test: (pw: string) => /[A-Z]/.test(pw) },
  { id: "lowercase", test: (pw: string) => /[a-z]/.test(pw) },
  { id: "number", test: (pw: string) => /[0-9]/.test(pw) },
  { id: "symbol", test: (pw: string) => /[^A-Za-z0-9]/.test(pw) },
] as const;

const PASSWORD_RULE_MESSAGES: Record<PasswordRuleId, string> = {
  length: "Password minimal 8 karakter",
  uppercase: "Password harus mengandung huruf besar (A-Z)",
  lowercase: "Password harus mengandung huruf kecil (a-z)",
  number: "Password harus mengandung angka (0-9)",
  symbol: "Password harus mengandung simbol (!@#$%^&*)",
};

/** Password for any form that creates a new password (sign-up, change, reset). Sign-in stays lenient so legacy accounts keep working. */
export const strongPasswordSchema = z.string().superRefine((pw, ctx) => {
  for (const rule of PASSWORD_RULES) {
    if (!rule.test(pw)) {
      ctx.addIssue({ code: "custom", message: PASSWORD_RULE_MESSAGES[rule.id] });
    }
  }
});

/** First Zod message per field, for inline field errors instead of one banner. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export const AbsenCountsSchema = z.object({
  hadir: z.number(),
  telat: z.number(),
  tidak_hadir: z.number(),
  libur: z.number(),
});

export const UserPublicSchema = z.object({
  id: z.string(),
  nama: z.string(),
  email: z.string(),
  departement: z.string(),
  jobs: z.string(),
  role: z.number(),
  photo_profile: z.string(),
  nik: z.string(),
  no_hp: z.string(),
  alamat: z.string(),
  asal_sekolah: z.string(),
  mulai_kerja: z.string(),
  akhir_kerja: z.string(),
  waktu_awal_kerja: z.string(),
  waktu_akhir_kerja: z.string(),
  absen: AbsenCountsSchema,
});

export const AbsenRecordSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  nama: z.string(),
  jobs: z.string(),
  departement: z.string(),
  status_hadir: z.union([z.number(), z.string()]),
  waktu_hadir: z.string(),
  waktu_keluar: z.string(),
  ket_keluar: z.union([z.number(), z.string()]),
  tanggal_hadir: z.string(),
});

export const TaskItemSchema = z.object({
  id: z.string(),
  email: z.string(),
  task_name: z.string(),
  description_task: z.string(),
  link_input: z.string(),
  deadline: z.string(),
  status: z.string(),
  jobs: z.string(),
  departement: z.string(),
  progress_link: z.string(),
  progress_note: z.string(),
});

export const FaqItemSchema = z.object({
  id: z.string(),
  no_ticket: z.string(),
  name: z.string(),
  email: z.string(),
  message: z.string(),
  status: z.string(),
  created_at: z.string(),
});

export const SignInSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
  jobs: z.enum(["Admin", "Sub Admin", "Karyawan", "Magang"]),
});

export const SignUpSchema = z.object({
  nama: z.string().trim().min(2, "Nama minimal 2 karakter"),
  email: z.string().trim().email("Format email tidak valid"),
  password: strongPasswordSchema,
  jobs: z.enum(["Karyawan", "Magang"]),
  departement: z.string().trim().min(1, "Departemen wajib diisi"),
  nik: z
    .string()
    .trim()
    .min(1, "NIK wajib diisi")
    .regex(/^\d{16}$/, "NIK harus 16 digit angka"),
  no_hp: z
    .string()
    .trim()
    .min(1, "Nomor HP wajib diisi")
    .refine(
      (v) => /^(\+62|62|0)8\d{7,12}$/.test(v.replace(/[\s-]/g, "")),
      "Format nomor HP tidak valid",
    ),
  asal_sekolah: z.string().trim().min(1, "Asal sekolah / universitas wajib diisi"),
});

export const ForgetRequestSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  jobs: z.enum(["Magang", "Karyawan"]),
});

export const ResetPasswordSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode OTP harus 6 digit angka"),
  password_baru: strongPasswordSchema,
});

export const AskSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  email: z.string().email("Format email tidak valid"),
  message: z.string().min(5, "Pesan minimal 5 karakter"),
});

export const ChangePasswordSchema = z
  .object({
    password_lama: z.string().min(1, "Password lama wajib diisi"),
    password_baru: strongPasswordSchema,
    konfirmasi_password: z.string().min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((d) => d.password_baru === d.konfirmasi_password, {
    message: "Password baru dan konfirmasi tidak cocok",
    path: ["konfirmasi_password"],
  });

