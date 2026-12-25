import type { z } from "zod";
import type { ChangePasswordRequestSchema } from "../../../dto/auth/change-password";

export type ChangePasswordRequestDto = z.infer<typeof ChangePasswordRequestSchema>;

