import type { z } from "zod";
import type { FaceListResponseDtoSchema, ProfileFormSchema } from "../../dto/profile";

export type ProfileForm = z.infer<typeof ProfileFormSchema>;
export type FaceListResponseDto = z.infer<typeof FaceListResponseDtoSchema>;

