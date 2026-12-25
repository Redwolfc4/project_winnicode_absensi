import type { z } from "zod";
import type { ApiMessageDtoSchema } from "../../dto/common";

export type ApiMessageDto = z.infer<typeof ApiMessageDtoSchema>;

