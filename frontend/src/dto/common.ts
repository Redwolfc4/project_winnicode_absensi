import { z } from "zod";
import type { ApiMessage } from "../models";

export const ApiMessageDtoSchema = z.object({ msg: z.string().optional() });
export type ApiMessageDto = z.infer<typeof ApiMessageDtoSchema>;

export const fromApiMessage = (dto: ApiMessageDto): ApiMessage => ({ message: dto.msg });
