import { z } from "zod";
import type { Dashboard, User } from "../models";
import { UserDtoSchema, fromUserDto } from "./user";

export const DashboardResponseDtoSchema = z.object({
  user: UserDtoSchema,
  today_status: z
    .object({
      sudah_masuk: z.boolean(),
      sudah_keluar: z.boolean(),
      latest: z
        .object({
          id: z.string().nullable().optional(),
          status_hadir: z.union([z.number(), z.string()]),
          waktu_hadir: z.string(),
          waktu_keluar: z.string(),
          tanggal_hadir: z.string(),
        })
        .nullable()
        .optional(),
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
    latest: dto.today_status.latest
      ? {
          id: dto.today_status.latest.id ?? "",
          status: dto.today_status.latest.status_hadir,
          checkInTime: dto.today_status.latest.waktu_hadir,
          checkOutTime: dto.today_status.latest.waktu_keluar,
          date: dto.today_status.latest.tanggal_hadir,
        }
      : null,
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
  nik: z.string().optional(),
  no_hp: z.string().optional(),
  alamat: z.string().optional(),
  asal_sekolah: z.string().optional(),
  waktu_awal_kerja: z.string().optional(),
  waktu_akhir_kerja: z.string().optional(),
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
  nik?: string;
  phone?: string;
  address?: string;
  school?: string;
  workStartTime?: string;
  workEndTime?: string;
}

export const toAdminAddUserRequest = (form: AdminAddUserForm): AdminAddUserRequestDto => ({
  nama: form.name,
  email: form.email,
  password: form.password,
  jobs: form.jobTitle,
  departement: form.department,
  mulai_kerja: form.startDate,
  akhir_kerja: form.endDate,
  ...(form.nik ? { nik: form.nik } : {}),
  ...(form.phone ? { no_hp: form.phone } : {}),
  ...(form.address ? { alamat: form.address } : {}),
  ...(form.school ? { asal_sekolah: form.school } : {}),
  ...(form.workStartTime ? { waktu_awal_kerja: form.workStartTime } : {}),
  ...(form.workEndTime ? { waktu_akhir_kerja: form.workEndTime } : {}),
});

export const AdminEditUserRequestDtoSchema = z.object({
  id: z.string(),
  nama: z.string().optional(),
  departement: z.string().optional(),
  jobs: z.string().optional(),
  mulai_kerja: z.string().optional(),
  akhir_kerja: z.string().optional(),
  nik: z.string().optional(),
  no_hp: z.string().optional(),
  alamat: z.string().optional(),
  asal_sekolah: z.string().optional(),
  waktu_awal_kerja: z.string().optional(),
  waktu_akhir_kerja: z.string().optional(),
});
export type AdminEditUserRequestDto = z.infer<typeof AdminEditUserRequestDtoSchema>;

export const toAdminEditUserRequest = (user: User): AdminEditUserRequestDto => ({
  id: user.id,
  nama: user.name,
  departement: user.department,
  jobs: user.jobTitle,
  mulai_kerja: user.startDate,
  akhir_kerja: user.endDate,
  nik: user.nik,
  no_hp: user.phone,
  alamat: user.address,
  asal_sekolah: user.school,
  waktu_awal_kerja: user.workStartTime,
  waktu_akhir_kerja: user.workEndTime,
});
