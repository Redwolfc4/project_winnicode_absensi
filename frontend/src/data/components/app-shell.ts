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

export const DEFAULT_AVATAR_URL = "https://i.ibb.co.com/5Yd94zx/user.png";

export const SIDEBAR_BRAND = {
  mark: "A",
  logoSrc: "/img/logo.png",
  name: "AbsensiKu",
  subtitle: "PT. Winnicode Garuda Teknologi",
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", labelKey: "dashboard" },
  { href: "/riwayat-kehadiran", labelKey: "attendance" },
  { href: "/task", labelKey: "tasks" },
  { href: "/my-profiles", labelKey: "profile" },
  { href: "/change-password", labelKey: "changePassword" },
  { href: "/kelola-admin", labelKey: "manageAdmins", allowedRoles: [1] },
  { href: "/riwayat-bantuan", labelKey: "supportHistory", allowedRoles: [1, 2] },
];
