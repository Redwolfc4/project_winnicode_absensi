import type { z } from "zod";
import type {
  ForgetRequestSchema,
  ForgetResponseDtoSchema,
  ResetPasswordRequestSchema,
} from "../../../dto/auth/forget";

export type ForgetRequestDto = z.infer<typeof ForgetRequestSchema>;
export type ForgetResponseDto = z.infer<typeof ForgetResponseDtoSchema>;
export type ResetPasswordRequestDto = z.infer<typeof ResetPasswordRequestSchema>;

export interface OtpRequestDto extends ResetPasswordRequestDto {
  token: string;
}

