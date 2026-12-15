import type { ReactNode } from "react";

export interface FrameProps {
  label: string;
  children: ReactNode;
}

export interface SceneProps {
  label: string;
}

export interface ArtIndexProps {
  index: number;
  label: string;
}
