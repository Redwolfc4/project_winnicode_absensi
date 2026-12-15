import { z } from "zod";
import { strongPasswordSchema } from "../../lib/validation";

export const SignUpRequestSchema = z.object({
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
export type SignUpRequestDto = z.infer<typeof SignUpRequestSchema>;
