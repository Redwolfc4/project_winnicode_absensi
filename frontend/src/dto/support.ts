import { z } from "zod";
import type { AskResult, SupportTicket } from "../models";

export const AskRequestSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  email: z.string().email("Format email tidak valid"),
  message: z.string().min(5, "Pesan minimal 5 karakter"),
});
export type AskRequestDto = z.infer<typeof AskRequestSchema>;

export const AskResponseDtoSchema = z.object({
  no_ticket: z.string().optional(),
  msg: z.string().optional(),
});
export type AskResponseDto = z.infer<typeof AskResponseDtoSchema>;

export const fromAskResponse = (dto: AskResponseDto): AskResult => ({
  ticketNo: dto.no_ticket,
  message: dto.msg,
});

export const FaqItemDtoSchema = z.object({
  id: z.string(),
  no_ticket: z.string(),
  name: z.string(),
  email: z.string(),
  message: z.string(),
  status: z.string(),
  created_at: z.string(),
});
export type FaqItemDto = z.infer<typeof FaqItemDtoSchema>;

export const SupportListResponseDtoSchema = z.object({ items: z.array(FaqItemDtoSchema), total: z.number().default(0) });
export type SupportListResponseDto = z.infer<typeof SupportListResponseDtoSchema>;

export const fromFaqItemDto = (dto: FaqItemDto): SupportTicket => ({
  id: dto.id,
  ticketNo: dto.no_ticket,
  name: dto.name,
  email: dto.email,
  message: dto.message,
  status: dto.status,
  createdAt: dto.created_at,
});

export const fromSupportListResponse = (dto: SupportListResponseDto): SupportTicket[] =>
  dto.items.map(fromFaqItemDto);

export const UpdateTicketStatusRequestDtoSchema = z.object({
  id: z.string(),
  status: z.enum(["Diproses", "Selesai"]),
});
export type UpdateTicketStatusRequestDto = z.infer<
  typeof UpdateTicketStatusRequestDtoSchema
>;
