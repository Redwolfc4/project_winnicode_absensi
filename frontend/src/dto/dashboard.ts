import { z } from "zod";
import type { Dashboard, User } from "../models";
import { UserDtoSchema, fromUserDto } from "./user";

export const DashboardResponseDtoSchema = z.object({
  user: UserDtoSchema,
  today_status: z
    .object({
      sudah_masuk: z.boolean(),
      sudah_keluar: z.boolean(),
    })
    .optional(),
  karyawan_magang: z.array(UserDtoSchema).optional(),
  total: z.number().optional(),
  page: z.number().optional(),
  per_page: z.number().optional(),
});
export type DashboardResponseDto = z.infer<typeof DashboardResponseDtoSchema>;

export const fromDashboardResponse = (dto: DashboardResponseDto): Dashboard => ({
  user: fromUserDto(dto.user),
  todayStatus: dto.today_status && {
    hasCheckedIn: dto.today_status.sudah_masuk,
    hasCheckedOut: dto.today_status.sudah_keluar,
  },
  interns: dto.karyawan_magang?.map(fromUserDto),
  total: dto.total,
});

export const AbsenRequestDtoSchema = z.object({
  user_id: z.string(),
  status_hadir: z.union([z.string(), z.number()]),
  action: z.enum(["Masuk", "Keluar"]),
});
export type AbsenRequestDto = z.infer<typeof AbsenRequestDtoSchema>;

export const toAbsenRequest = (input: {
  userId: string;
  action: "Masuk" | "Keluar";
}): AbsenRequestDto => ({
  user_id: input.userId,
  status_hadir: "1",
  action: input.action,
});

export const AdminAddUserRequestDtoSchema = z.object({
  nama: z.string(),
  email: z.string(),
  password: z.string(),
  jobs: z.string(),
  departement: z.string(),
  mulai_kerja: z.string(),
  akhir_kerja: z.string(),
});
export type AdminAddUserRequestDto = z.infer<typeof AdminAddUserRequestDtoSchema>;

export interface AdminAddUserForm {
  name: string;
  email: string;
  password: string;
  jobTitle: string;
  department: string;
  startDate: string;
  endDate: string;
}

export const toAdminAddUserRequest = (form: AdminAddUserForm): AdminAddUserRequestDto => ({
  nama: form.name,
  email: form.email,
  password: form.password,
  jobs: form.jobTitle,
  departement: form.department,
  mulai_kerja: form.startDate,
  akhir_kerja: form.endDate,
});

export const AdminEditUserRequestDtoSchema = z.object({
  id: z.string(),
  nama: z.string().optional(),
  departement: z.string().optional(),
  jobs: z.string().optional(),
  mulai_kerja: z.string().optional(),
  akhir_kerja: z.string().optional(),
});
export type AdminEditUserRequestDto = z.infer<typeof AdminEditUserRequestDtoSchema>;

export const toAdminEditUserRequest = (user: User): AdminEditUserRequestDto => ({
  id: user.id,
  nama: user.name,
  departement: user.department,
  jobs: user.jobTitle,
  mulai_kerja: user.startDate,
  akhir_kerja: user.endDate,
});
