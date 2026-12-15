"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isMotionReduced, subscribeMotion } from "../../lib/motion";
import type {
  CarouselItemProps,
  HorizontalScrollSectionProps,
  SectionHeadingProps,
} from "../../types/components/landing/HorizontalScrollSection";

// Pin hanya di layar lebar dan saat animasi tidak dimatikan (sistem maupun widget aksesibilitas).
const subscribePin = subscribeMotion;
const getPin = () => window.matchMedia("(min-width: 768px)").matches && !isMotionReduced();
const getPinServer = () => false;

export function SectionHeading({ eyebrow, title }: SectionHeadingProps) {
  return (
    <div className="text-center mb-10">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#fa1fa6] mb-3">{eyebrow}</p>
      <h2 className="text-2xl md:text-3xl font-bold tracking-tight">{title}</h2>
    </div>
  );
}

export function CarouselItem({ children }: CarouselItemProps) {
  return <div className="w-[min(86vw,27rem)] shrink-0 snap-start [&>*]:h-full">{children}</div>;
}

/**
 * Baris kartu yang bergeser horizontal mengikuti scroll vertikal.
 * Di layar >= md, section "dipaku" (sticky) sampai kartu habis bergeser,
 * lalu halaman lanjut ke section berikutnya. Berlaku untuk scroll ke bawah
 * maupun ke atas. Di layar kecil atau saat reduced-motion aktif, berubah
 * menjadi carousel geser biasa (swipe).
 */
export function HorizontalScrollSection({
  eyebrow,
  title,
  children,
}: HorizontalScrollSectionProps) {
  const outerRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const enabled = useSyncExternalStore(subscribePin, getPin, getPinServer);
  // overflow: sisa lebar yang harus ditempuh kartu. height: tinggi isi. top: posisi tempel agar isi di tengah layar.
  const [metrics, setMetrics] = useState({ overflow: 0, height: 0, top: 16 });

  useEffect(() => {
    const sticky = stickyRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!enabled || !sticky || !viewport || !track) return;
    const measure = () => {
      const overflow = Math.max(0, Math.ceil(track.scrollWidth - viewport.clientWidth));
      const height = sticky.offsetHeight;
      const top = Math.max(16, Math.round((window.innerHeight - height) / 2));
      setMetrics((prev) =>
        prev.overflow === overflow && prev.height === height && prev.top === top ? prev : { overflow, height, top },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(sticky);
    observer.observe(viewport);
    observer.observe(track);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [enabled]);

  const { overflow, height, top } = metrics;
  const pinned = enabled && overflow > 0;

  // Terjemahkan posisi scroll vertikal menjadi geseran horizontal.
  useEffect(() => {
    const outer = outerRef.current;
    const track = trackRef.current;
    if (!pinned || !outer || !track) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, (top - outer.getBoundingClientRect().top) / overflow));
      track.style.transform = `translate3d(${-progress * overflow}px,0,0)`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
      track.style.transform = "";
    };
  }, [pinned, overflow, top]);

  return (
    <section
      ref={outerRef}
      className="mt-24"
      style={pinned ? { height: `${height + overflow}px` } : undefined}
    >
      <div ref={stickyRef} className={pinned ? "sticky" : undefined} style={pinned ? { top } : undefined}>
        <SectionHeading eyebrow={eyebrow} title={title} />
        <div
          ref={viewportRef}
          className={`-mx-6 px-6 py-2 ${pinned ? "overflow-hidden" : "overflow-x-auto snap-x snap-mandatory pb-4"}`}
        >
          <div ref={trackRef} className="flex w-max gap-5 will-change-transform">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
