import { z } from "zod";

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
  nama: z.string().min(2, "Nama minimal 2 karakter"),
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(6, "Password minimal 6 karakter"),
  jobs: z.enum(["Karyawan", "Magang"]),
  departement: z.string().optional(),
  nik: z.string().optional(),
  no_hp: z.string().optional(),
  asal_sekolah: z.string().optional(),
});

export const AskSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  email: z.string().email("Format email tidak valid"),
  message: z.string().min(5, "Pesan minimal 5 karakter"),
});

export const ChangePasswordSchema = z
  .object({
    password_lama: z.string().min(1, "Password lama wajib diisi"),
    password_baru: z.string().min(6, "Password baru minimal 6 karakter"),
    konfirmasi_password: z.string().min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((d) => d.password_baru === d.konfirmasi_password, {
    message: "Password baru dan konfirmasi tidak cocok",
    path: ["konfirmasi_password"],
  });

export type UserPublic = z.infer<typeof UserPublicSchema>;
export type AbsenRecord = z.infer<typeof AbsenRecordSchema>;
export type TaskItem = z.infer<typeof TaskItemSchema>;
export type FaqItem = z.infer<typeof FaqItemSchema>;

