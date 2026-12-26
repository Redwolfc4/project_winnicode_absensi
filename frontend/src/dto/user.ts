import { z } from "zod";
import type { AttendanceCounts, User } from "../models";

export const AttendanceCountsDtoSchema = z.object({
  hadir: z.number(),
  telat: z.number(),
  tidak_hadir: z.number(),
  libur: z.number(),
});
import type { AttendanceCountsDto, UserDto } from "../types/dto/user";
export type { AttendanceCountsDto, UserDto };

export const UserDtoSchema = z.object({
  id: z.string(),
  nama: z.string(),
  email: z.string(),
  departement: z.string(),
  jobs: z.string(),
  role: z.number(),
  photo_profile: z.string(),
  nip: z.string().optional().default(""),
  nik: z.string(),
  no_hp: z.string(),
  alamat: z.string(),
  asal_sekolah: z.string(),
  mulai_kerja: z.string(),
  akhir_kerja: z.string(),
  waktu_awal_kerja: z.string(),
  waktu_akhir_kerja: z.string(),
  absen: AttendanceCountsDtoSchema,
  face_enrolled: z.boolean().optional().default(false),
  face_enrolled_at: z.string().nullable().optional(),
});


export const fromAttendanceCountsDto = (dto: AttendanceCountsDto): AttendanceCounts => ({
  present: dto.hadir,
  late: dto.telat,
  absent: dto.tidak_hadir,
  leave: dto.libur,
});

export const fromUserDto = (dto: UserDto): User => ({
  id: dto.id,
  name: dto.nama,
  email: dto.email,
  department: dto.departement,
  jobTitle: dto.jobs,
  role: dto.role,
  photoUrl: dto.photo_profile,
  nip: dto.nip ?? "",
  nik: dto.nik,
  phone: dto.no_hp,
  address: dto.alamat,
  school: dto.asal_sekolah,
  startDate: dto.mulai_kerja,
  endDate: dto.akhir_kerja,
  workStartTime: dto.waktu_awal_kerja,
  workEndTime: dto.waktu_akhir_kerja,
  attendance: fromAttendanceCountsDto(dto.absen),
  faceEnrolled: dto.face_enrolled,
  faceEnrolledAt: dto.face_enrolled_at ?? null,
});
