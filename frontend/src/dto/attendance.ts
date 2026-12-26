import { z } from "zod";
import type { AttendanceRecord } from "../models";

export const AttendanceItemDtoSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  nama: z.string(),
  jobs: z.string(),
  departement: z.string(),
  status_hadir: z.union([z.number(), z.string()]),
  waktu_hadir: z.string(),
  waktu_keluar: z.string(),
  ket_keluar: z.union([z.number(), z.string()]),
  tanggal_hadir: z.string(),
  photo_url: z.string().nullable().optional(),
  face_verified: z.boolean().optional(),
  face_score: z.number().nullable().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  accuracy_m: z.number().nullable().optional(),
  distance_m: z.number().nullable().optional(),
  location_status: z.string().optional(),
  location_name: z.string().optional().default(""),
  tanggal_iso: z.string().nullable().optional(),
  catatan_keluar: z.string().optional(),
});
import type { AttendanceItemDto, AttendanceListResponseDto } from "../types/dto/attendance";
export type { AttendanceItemDto };

export const AttendanceListResponseDtoSchema = z.object({
  items: z.array(AttendanceItemDtoSchema),
  total: z.number().default(0),
});
export type { AttendanceListResponseDto };

export const fromAttendanceItemDto = (dto: AttendanceItemDto): AttendanceRecord => ({
  id: dto.id,
  userId: dto.user_id,
  name: dto.nama,
  jobTitle: dto.jobs,
  department: dto.departement,
  status: dto.status_hadir,
  checkInTime: dto.waktu_hadir,
  checkOutTime: dto.waktu_keluar,
  checkOutNote: dto.ket_keluar,
  date: dto.tanggal_hadir,
  photoUrl: dto.photo_url,
  faceVerified: dto.face_verified,
  faceScore: dto.face_score,
  latitude: dto.latitude,
  longitude: dto.longitude,
  accuracyM: dto.accuracy_m,
  distanceM: dto.distance_m,
  locationStatus: dto.location_status,
  locationName: dto.location_name ?? "",
  dateIso: dto.tanggal_iso,
  checkoutNoteText: dto.catatan_keluar ?? "",
});

export const fromAttendanceListResponse = (
  dto: AttendanceListResponseDto,
): AttendanceRecord[] => dto.items.map(fromAttendanceItemDto);

export const UpdateAttendanceRequestDtoSchema = z.object({
  id: z.string(),
  status_hadir: z.union([z.number(), z.string()]),
});
export type { UpdateAttendanceRequestDto } from "../types/dto/attendance";

export const DeleteAttendanceRequestDtoSchema = z.object({ id: z.string() });
export type { DeleteAttendanceRequestDto } from "../types/dto/attendance";
