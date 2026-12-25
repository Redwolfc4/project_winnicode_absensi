import type { z } from "zod";
import type { MeResponseDtoSchema } from "../../../dto/auth/session";

export type MeResponseDto = z.infer<typeof MeResponseDtoSchema>;

