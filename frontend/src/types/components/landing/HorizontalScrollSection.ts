import type { ReactNode } from "react";

export interface SectionHeadingProps {
  eyebrow: string;
  title: string;
}

export interface CarouselItemProps {
  children: ReactNode;
}

export interface HorizontalScrollSectionProps {
  eyebrow: string;
  title: string;
  children: ReactNode;
}
