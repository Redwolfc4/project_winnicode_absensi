"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { isMotionReduced, subscribeMotion } from "../../lib/motion";

const FALLBACK_SRC = "/img/authentication_home.svg";
const DEFAULT_INTERVAL_MS = 5000;

interface ImageCarouselProps {
  slides: readonly { src: string }[];
  /** Accessible prefix for the dot buttons, e.g. dict.common.slide ("Slide"). */
  slideLabel: string;
  /** Autoplay delay between slides in milliseconds. */
  intervalMs?: number;
  className?: string;
}

/**
 * Auto-playing crossfade carousel with pill dot indicators.
 * Pauses on hover/focus and while the tab is hidden; autoplay is disabled
 * entirely when the user prefers reduced motion.
 */
export default function ImageCarousel({
  slides,
  slideLabel,
  intervalMs = DEFAULT_INTERVAL_MS,
  className = "",
}: ImageCarouselProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [failed, setFailed] = useState<boolean[]>(() => slides.map(() => false));
  const reducedMotion = useSyncExternalStore(subscribeMotion, isMotionReduced, () => false);

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    if (paused || hidden || reducedMotion || slides.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [index, paused, hidden, reducedMotion, intervalMs, slides.length]);

  if (slides.length === 0) return null;
  const current = Math.min(index, slides.length - 1);

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      className={`relative aspect-[4/3] w-full overflow-hidden rounded-3xl shadow-xl ring-1 ring-slate-200/60 dark:ring-slate-800/60 ${className}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {slides.map((slide, i) => (
        <div
          key={slide.src}
          aria-hidden={i !== current}
          className={`absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none ${
            i === current ? "z-10 opacity-100" : "z-0 opacity-0"
          }`}
        >
          <Image
            src={failed[i] ? FALLBACK_SRC : slide.src}
            alt=""
            fill
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="object-cover"
            loading={i === 0 ? "eager" : "lazy"}
            priority={i === 0}
            unoptimized={failed[i]}
            onError={() =>
              setFailed((prev) => prev.map((value, itemIndex) => (itemIndex === i ? true : value)))
            }
          />
        </div>
      ))}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/20 via-transparent to-transparent" />
      <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
        {slides.map((slide, i) => (
          <button
            key={slide.src}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`${slideLabel} ${i + 1}`}
            aria-current={i === current}
            className={`h-2 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-all duration-500 ease-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              i === current ? "w-7 bg-white" : "w-2 bg-white/50 hover:bg-white/80"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
