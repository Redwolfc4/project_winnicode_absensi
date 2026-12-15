export type NavKey =
  | "dashboard"
  | "attendance"
  | "tasks"
  | "profile"
  | "changePassword"
  | "manageAdmins"
  | "supportHistory";

export interface NavItem {
  href: string;
  labelKey: NavKey;
  allowedRoles?: number[];
}
