import type { User } from "./user";

export interface TodayStatus {
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
}

export interface Dashboard {
  user: User;
  todayStatus?: TodayStatus;
  interns?: User[];
  total?: number;
}
