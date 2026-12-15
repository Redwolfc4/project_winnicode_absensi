// Foto landing: default dimuat dari file lokal `public/landing`.
// Setel NEXT_PUBLIC_LANDING_ASSET_BASE ke URL publik MinIO (mis.
// http://localhost:9000/absensiku/landing) untuk memuat dari bucket —
// lihat scripts/upload-landing-assets.sh.
const BASE = (process.env.NEXT_PUBLIC_LANDING_ASSET_BASE ?? "/landing").replace(/\/+$/, "");

export const landingAsset = (file: string): string => `${BASE}/${file}`;

export const HERO_PHOTO = "hero.webp";

export const FEATURE_PHOTOS = [
  "feature-absensi.webp",
  "feature-rekap.webp",
  "feature-tugas.webp",
  "feature-bantuan.webp",
  "feature-riwayat.webp",
  "feature-ekspor.webp",
  "feature-profil.webp",
  "feature-aman.webp",
];

export const ROLE_PHOTOS = ["role-admin.webp", "role-subadmin.webp", "role-karyawan.webp"];

export const STATUS_PHOTOS = [
  "status-hadir.webp",
  "status-telat.webp",
  "status-tidak-hadir.webp",
  "status-libur.webp",
];
