import type { z } from "zod";
import type { AttendanceCountsDtoSchema, UserDtoSchema } from "../../dto/user";

export type AttendanceCountsDto = z.infer<typeof AttendanceCountsDtoSchema>;
export type UserDto = z.infer<typeof UserDtoSchema>;

