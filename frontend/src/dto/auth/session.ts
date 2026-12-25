import { z } from "zod";
import type { User } from "../../models";
import { UserDtoSchema, fromUserDto } from "../user";

export const MeResponseDtoSchema = z.object({ user: UserDtoSchema });
import type { MeResponseDto } from "../../types/dto/auth/session";
export type { MeResponseDto };

export const fromMeResponse = (dto: MeResponseDto): User => fromUserDto(dto.user);
