import type { z } from "zod";
import type { SignInRequestSchema, SignInResponseDtoSchema } from "../../../dto/auth/sign-in";

export type SignInRequestDto = z.infer<typeof SignInRequestSchema>;
export type SignInResponseDto = z.infer<typeof SignInResponseDtoSchema>;

