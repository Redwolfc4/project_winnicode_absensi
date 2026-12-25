import { z } from "zod";
import { strongPasswordSchema } from "../../lib/validation";
import type { ForgetResult } from "../../models";

export const ForgetRequestSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  jobs: z.enum(["Admin", "Sub Admin", "Karyawan", "Magang"]),
});
import type { ForgetResponseDto } from "../../types/dto/auth/forget";
export type {
  ForgetRequestDto,
  ForgetResponseDto,
  OtpRequestDto,
  ResetPasswordRequestDto,
} from "../../types/dto/auth/forget";

export const ForgetResponseDtoSchema = z.object({
  token: z.string(),
  msg: z.string(),
});


export const fromForgetResponse = (dto: ForgetResponseDto): ForgetResult => ({
  resetToken: dto.token,
  message: dto.msg,
});

export const ResetPasswordRequestSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode OTP harus 6 digit angka"),
  password_baru: strongPasswordSchema,
});

