export type NavKey =
  | "dashboard"
  | "attendance"
  | "tasks"
  | "profile"
  | "changePassword"
  | "manageUsers"
  | "supportHistory"
  | "settings";

export type NavIconName =
  | "dashboard"
  | "calendar-check"
  | "list-checks"
  | "user"
  | "key-round"
  | "users"
  | "shield-check"
  | "life-buoy"
  | "settings";

export interface NavItem {
  href: string;
  labelKey: NavKey;
  /** Modul backend (katalog `domain::rbac::CATALOG`) pemilik item ini. */
  module: string;
  icon: NavIconName;
  allowedRoles?: number[];
}
