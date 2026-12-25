import type { z } from "zod";
import type {
  AskRequestSchema,
  AskResponseDtoSchema,
  FaqItemDtoSchema,
  SupportListResponseDtoSchema,
  UpdateTicketStatusRequestDtoSchema,
} from "../../dto/support";

export type AskRequestDto = z.infer<typeof AskRequestSchema>;
export type AskResponseDto = z.infer<typeof AskResponseDtoSchema>;
export type FaqItemDto = z.infer<typeof FaqItemDtoSchema>;
export type SupportListResponseDto = z.infer<typeof SupportListResponseDtoSchema>;
export type UpdateTicketStatusRequestDto = z.infer<typeof UpdateTicketStatusRequestDtoSchema>;

