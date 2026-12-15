import { z } from "zod";
import type { User } from "../models";
import { UserDtoSchema, fromUserDto } from "./user";

export const AdminListResponseDtoSchema = z.object({ admins: z.array(UserDtoSchema) });
export type AdminListResponseDto = z.infer<typeof AdminListResponseDtoSchema>;

export const fromAdminListResponse = (dto: AdminListResponseDto): User[] =>
  dto.admins.map(fromUserDto);

export const CreateAdminRequestDtoSchema = z.object({
  nama: z.string(),
  email: z.string(),
  password: z.string(),
  jobs: z.string().optional(),
  departement: z.string().optional(),
});
export type CreateAdminRequestDto = z.infer<typeof CreateAdminRequestDtoSchema>;

export interface CreateAdminForm {
  name: string;
  email: string;
  password: string;
  jobTitle: string;
  department: string;
}

export const toCreateAdminRequest = (form: CreateAdminForm): CreateAdminRequestDto => ({
  nama: form.name,
  email: form.email,
  password: form.password,
  jobs: form.jobTitle,
  departement: form.department,
});

export const DeleteAdminRequestDtoSchema = z.object({ id: z.string() });
export type DeleteAdminRequestDto = z.infer<typeof DeleteAdminRequestDtoSchema>;
