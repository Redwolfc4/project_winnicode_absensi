export type NavKey =
  | "dashboard"
  | "attendance"
  | "tasks"
  | "profile"
  | "changePassword"
  | "manageUsers"
  | "supportHistory"
  | "settings"
  | "rbac";

export type NavIconName =
  | "dashboard"
  | "calendar-check"
  | "list-checks"
  | "user"
  | "key-round"
  | "users"
  | "shield-check"
  | "life-buoy"
  | "settings"
  | "bell";

export interface NavItem {
  href: string;
  labelKey: NavKey;
  /** Modul backend (katalog `domain::rbac::CATALOG`) pemilik item ini. */
  module: string;
  icon: NavIconName;
  allowedRoles?: number[];
  /** Permission efektif yang wajib dimiliki agar menu tampil (UI saja; backend enforcement). */
  permission?: string;
}
