import type { NavItem } from "../../types/data/components/app-shell";

export type { NavItem, NavKey } from "../../types/data/components/app-shell";

export const DEFAULT_AVATAR_URL = "/avatar-default.png";

export const SIDEBAR_BRAND = {
  mark: "A",
  logoSrc: "/img/logo.webp",
  name: "AbsensiKu",
  subtitle: "PT. Winnicode Garuda Teknologi",
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", labelKey: "dashboard", module: "absensi", icon: "dashboard", permission: "absensi.read" },
  { href: "/riwayat-kehadiran", labelKey: "attendance", module: "riwayat", icon: "calendar-check", permission: "riwayat.read" },
  { href: "/task", labelKey: "tasks", module: "tasks", icon: "list-checks", permission: "tasks.read" },
  { href: "/kelola-pengguna", labelKey: "manageUsers", module: "users", icon: "users", allowedRoles: [1, 2], permission: "users.read" },
  { href: "/riwayat-bantuan", labelKey: "supportHistory", module: "bantuan", icon: "life-buoy", allowedRoles: [1, 2], permission: "bantuan.manage" },
];

/** Tautan di halaman Pengaturan (bukan nav utama sidebar). */
export const SETTINGS_LINKS: NavItem[] = [
  { href: "/my-profiles", labelKey: "profile", module: "profil", icon: "user" },
  { href: "/change-password", labelKey: "changePassword", module: "profil", icon: "key-round" },
  { href: "/rbac", labelKey: "rbac", module: "rbac", icon: "shield-check", allowedRoles: [1, 2], permission: "rbac.manage" },
];

/** Filters navigation or settings links based on user role and effective permissions. */
export function filterVisibleNavItems(
  items: NavItem[],
  userRole: number | undefined,
  permissions: Set<string> | undefined,
  permissionsLoading: boolean,
): NavItem[] {
  return items.filter((item) => {
    if (item.allowedRoles && !(userRole != null && item.allowedRoles.includes(userRole))) {
      return false;
    }
    if (!permissionsLoading && item.permission && permissions && !permissions.has(item.permission)) {
      return false;
    }
    return true;
  });
}

/** Pengaturan: di navigasi profil (bawah sidebar), bukan daftar nav utama. */
export const SETTINGS_NAV_ITEM: NavItem = {
  href: "/pengaturan",
  labelKey: "settings",
  module: "pengaturan",
  icon: "settings",
  permission: "pengaturan.view",
};
