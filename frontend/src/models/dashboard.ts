import type { User } from "./user";

export interface TodayLatest {
  id: string;
  status: number | string;
  checkInTime: string;
  checkOutTime: string;
  date: string;
}

export interface TodayStatus {
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
  latest?: TodayLatest | null;
}

export interface Dashboard {
  user: User;
  todayStatus?: TodayStatus;
  interns?: User[];
  total?: number;
}
