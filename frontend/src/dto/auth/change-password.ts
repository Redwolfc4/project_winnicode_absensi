import { z } from "zod";
import { strongPasswordSchema } from "../../lib/validation";

export const ChangePasswordRequestSchema = z
  .object({
    password_lama: z.string().min(1, "Password lama wajib diisi"),
    password_baru: strongPasswordSchema,
    konfirmasi_password: z.string().min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((d) => d.password_baru === d.konfirmasi_password, {
    message: "Password baru dan konfirmasi tidak cocok",
    path: ["konfirmasi_password"],
  });
export type { ChangePasswordRequestDto } from "../../types/dto/auth/change-password";
