export interface ImageCarouselProps {
  slides: readonly { src: string }[];
  /** Accessible prefix for the dot buttons, e.g. dict.common.slide ("Slide"). */
  slideLabel: string;
  /** Autoplay delay between slides in milliseconds. */
  intervalMs?: number;
  className?: string;
}

