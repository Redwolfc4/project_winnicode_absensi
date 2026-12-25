import { z } from "zod";
import type { ActivityEntityType, ActivityLogItem } from "../models";

export const ActivityLogItemDtoSchema = z.object({
  id: z.string(),
  entity_type: z.enum(["tasks", "absen_magang", "faq", "users"]),
  entity_id: z.string(),
  action: z.string(),
  from_status: z.string().default(""),
  to_status: z.string().default(""),
  actor_id: z.string().default(""),
  actor_name: z.string().default(""),
  actor_email: z.string().default(""),
  actor_role: z.string().default(""),
  note: z.string().default(""),
  created_at: z.string(),
});

export const ActivityListResponseDtoSchema = z.object({
  result: z.string().optional(),
  items: z.array(ActivityLogItemDtoSchema).default([]),
});

import type { ActivityListResponseDto } from "../types/dto/activity";
export type { ActivityListResponseDto };

export const fromActivityListResponse = (dto: ActivityListResponseDto): ActivityLogItem[] =>
  dto.items.map((item) => ({
    id: item.id,
    entityType: item.entity_type as ActivityEntityType,
    entityId: item.entity_id,
    action: item.action,
    fromStatus: item.from_status,
    toStatus: item.to_status,
    actorId: item.actor_id,
    actorName: item.actor_name,
    actorEmail: item.actor_email,
    actorRole: item.actor_role,
    note: item.note,
    createdAt: item.created_at,
  }));

