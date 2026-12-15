export type ThemePref = "system" | "light" | "dark";

export type SizePref = "normal" | "large" | "xlarge";

export interface Prefs {
  theme: ThemePref;
  size: SizePref;
  motion: boolean;
}
