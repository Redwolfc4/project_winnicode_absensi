import type { z } from "zod";
import type {
  AbsenRequestDtoSchema,
  AdminAddUserRequestDtoSchema,
  AdminEditUserRequestDtoSchema,
  DashboardResponseDtoSchema,
} from "../../dto/dashboard";

export type DashboardResponseDto = z.infer<typeof DashboardResponseDtoSchema>;
export type AbsenRequestDto = z.infer<typeof AbsenRequestDtoSchema>;
export type AdminAddUserRequestDto = z.infer<typeof AdminAddUserRequestDtoSchema>;

export interface AdminAddUserForm {
  name: string;
  email: string;
  password: string;
  jobTitle: string;
  department: string;
  startDate: string;
  endDate: string;
  nik?: string;
  phone?: string;
  address?: string;
  school?: string;
  workStartTime?: string;
  workEndTime?: string;
}

export type AdminEditUserRequestDto = z.infer<typeof AdminEditUserRequestDtoSchema>;

