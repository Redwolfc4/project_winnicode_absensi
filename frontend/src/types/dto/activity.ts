import type { z } from "zod";
import type { ActivityListResponseDtoSchema } from "../../dto/activity";

export type ActivityListResponseDto = z.infer<typeof ActivityListResponseDtoSchema>;

