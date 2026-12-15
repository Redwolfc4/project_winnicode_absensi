import { z } from "zod";
import type { User } from "../../models";
import { UserDtoSchema, fromUserDto } from "../user";

export const MeResponseDtoSchema = z.object({ user: UserDtoSchema });
export type MeResponseDto = z.infer<typeof MeResponseDtoSchema>;

export const fromMeResponse = (dto: MeResponseDto): User => fromUserDto(dto.user);
