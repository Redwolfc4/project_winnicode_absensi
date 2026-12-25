export type ActivityEntityType = "tasks" | "absen_magang" | "faq" | "users";

export interface ActivityLogItem {
  id: string;
  entityType: ActivityEntityType;
  entityId: string;
  action: string;
  fromStatus: string;
  toStatus: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  note: string;
  createdAt: string;
}

