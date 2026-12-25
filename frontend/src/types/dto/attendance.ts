import type { z } from "zod";
import type {
  AttendanceItemDtoSchema,
  AttendanceListResponseDtoSchema,
  DeleteAttendanceRequestDtoSchema,
  UpdateAttendanceRequestDtoSchema,
} from "../../dto/attendance";

export type AttendanceItemDto = z.infer<typeof AttendanceItemDtoSchema>;
export type AttendanceListResponseDto = z.infer<typeof AttendanceListResponseDtoSchema>;
export type UpdateAttendanceRequestDto = z.infer<typeof UpdateAttendanceRequestDtoSchema>;
export type DeleteAttendanceRequestDto = z.infer<typeof DeleteAttendanceRequestDtoSchema>;

