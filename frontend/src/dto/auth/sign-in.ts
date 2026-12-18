import { z } from "zod";
import type { SignInResult } from "../../models";

export const SignInRequestSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
  jobs: z.enum(["Admin", "Sub Admin", "Karyawan", "Magang"]),
});
export type SignInRequestDto = z.infer<typeof SignInRequestSchema>;

export const SignInResponseDtoSchema = z.object({
  token: z.string().optional(),
  msg: z.string().optional(),
  redirect: z.string().optional(),
});
export type SignInResponseDto = z.infer<typeof SignInResponseDtoSchema>;

export const fromSignInResponse = (dto: SignInResponseDto): SignInResult => ({
  token: dto.token,
  message: dto.msg,
  redirect: dto.redirect,
});
