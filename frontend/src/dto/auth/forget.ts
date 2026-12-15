import { z } from "zod";
import { strongPasswordSchema } from "../../lib/validation";
import type { ForgetResult } from "../../models";

export const ForgetRequestSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  jobs: z.enum(["Magang", "Karyawan"]),
});
export type ForgetRequestDto = z.infer<typeof ForgetRequestSchema>;

export const ForgetResponseDtoSchema = z.object({
  token: z.string(),
  msg: z.string(),
  otp_preview: z.string().optional(),
});
export type ForgetResponseDto = z.infer<typeof ForgetResponseDtoSchema>;

export const fromForgetResponse = (dto: ForgetResponseDto): ForgetResult => ({
  resetToken: dto.token,
  message: dto.msg,
  otpPreview: dto.otp_preview,
});

export const ResetPasswordRequestSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode OTP harus 6 digit angka"),
  password_baru: strongPasswordSchema,
});
export type ResetPasswordRequestDto = z.infer<typeof ResetPasswordRequestSchema>;

export interface OtpRequestDto extends ResetPasswordRequestDto {
  token: string;
}
