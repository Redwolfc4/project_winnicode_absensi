import { z } from "zod";
import type { ApiMessage } from "../models";

export const ApiMessageDtoSchema = z.object({ msg: z.string().optional() });
import type { ApiMessageDto } from "../types/dto/common";
export type { ApiMessageDto };

export const fromApiMessage = (dto: ApiMessageDto): ApiMessage => ({ message: dto.msg });
