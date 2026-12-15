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
  { href: "/dashboard", labelKey: "dashboard", module: "absensi", icon: "dashboard" },
  { href: "/riwayat-kehadiran", labelKey: "attendance", module: "riwayat", icon: "calendar-check" },
  { href: "/task", labelKey: "tasks", module: "tasks", icon: "list-checks" },
  { href: "/kelola-pengguna", labelKey: "manageUsers", module: "users", icon: "users", allowedRoles: [1, 2] },
  { href: "/riwayat-bantuan", labelKey: "supportHistory", module: "bantuan", icon: "life-buoy", allowedRoles: [1, 2] },
];

/** Tautan di halaman Pengaturan (bukan nav utama sidebar). */
export const SETTINGS_LINKS: NavItem[] = [
  { href: "/my-profiles", labelKey: "profile", module: "profil", icon: "user" },
  { href: "/change-password", labelKey: "changePassword", module: "profil", icon: "key-round" },
];

/** Pengaturan: di navigasi profil (bawah sidebar), bukan daftar nav utama. */
export const SETTINGS_NAV_ITEM: NavItem = {
  href: "/pengaturan",
  labelKey: "settings",
  module: "pengaturan",
  icon: "settings",
};
