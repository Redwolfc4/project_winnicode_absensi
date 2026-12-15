import { z } from "zod";
import type { UploadResult } from "../models";

export const UpdateProfileRequestDtoSchema = z.object({
  nama: z.string().optional(),
  no_hp: z.string().optional(),
  alamat: z.string().optional(),
  asal_sekolah: z.string().optional(),
  nik: z.string().optional(),
  photo_profile: z.string().optional(),
});
export type UpdateProfileRequestDto = z.infer<typeof UpdateProfileRequestDtoSchema>;

export interface UpdateProfileForm {
  name: string;
  phone: string;
  address: string;
  school: string;
  nik: string;
  photoUrl: string;
}

export const toUpdateProfileRequest = (form: UpdateProfileForm): UpdateProfileRequestDto => ({
  nama: form.name,
  no_hp: form.phone,
  alamat: form.address,
  asal_sekolah: form.school,
  nik: form.nik,
  photo_profile: form.photoUrl,
});

export const UploadPhotoResponseDtoSchema = z.object({
  url: z.string(),
  msg: z.string(),
});
export type UploadPhotoResponseDto = z.infer<typeof UploadPhotoResponseDtoSchema>;

export const fromUploadPhotoResponse = (dto: UploadPhotoResponseDto): UploadResult => ({
  url: dto.url,
  message: dto.msg,
});
