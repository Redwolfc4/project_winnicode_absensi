"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type RefObject, useEffect, useSyncExternalStore } from "react";
import { isMotionReduced, subscribeMotion } from "./motion";

let registered = false;

export function ensureGSAP(): typeof gsap {
  if (!registered && typeof window !== "undefined") {
    gsap.registerPlugin(ScrollTrigger);
    registered = true;
  }
  return gsap;
}

const getMotionActive = () => !isMotionReduced();
const getMotionServer = () => false;

/** Subscribes to system prefers-reduced-motion and AccessibilityWidget toggle. */
export function useMotionEnabled(): boolean {
  return useSyncExternalStore(subscribeMotion, getMotionActive, getMotionServer);
}

/**
 * Applies coordinated GSAP entrance and ScrollTrigger reveals inside containerRef.
 * Automatically reverts when disabled via AccessibilityWidget or on unmount.
 */
export function useGsapReveal(containerRef: RefObject<HTMLElement | null>) {
  const motionEnabled = useMotionEnabled();

  useEffect(() => {
    const scope = containerRef.current;
    if (!motionEnabled || !scope) return;

    ensureGSAP();
    const ctx = gsap.context(() => {
      const heroItems = scope.querySelectorAll<HTMLElement>('[data-gsap="hero-item"]');
      if (heroItems.length > 0) {
        gsap.from(heroItems, {
          y: 26,
          opacity: 0,
          duration: 0.72,
          stagger: 0.1,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
      }

      const heroMedia = scope.querySelectorAll<HTMLElement>('[data-gsap="hero-media"]');
      if (heroMedia.length > 0) {
        gsap.from(heroMedia, {
          scale: 0.94,
          y: 20,
          opacity: 0,
          duration: 0.85,
          delay: 0.12,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
      }

      scope.querySelectorAll<HTMLElement>('[data-gsap="stagger-group"]').forEach((group) => {
        const items = group.querySelectorAll<HTMLElement>('[data-gsap-item]');
        if (items.length === 0) return;
        gsap.from(items, {
          y: 24,
          opacity: 0,
          duration: 0.6,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: group,
            start: "top 86%",
            once: true,
          },
        });
      });

      scope.querySelectorAll<HTMLElement>('[data-gsap="reveal-up"]').forEach((el) => {
        gsap.from(el, {
          y: 26,
          opacity: 0,
          duration: 0.65,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 88%",
            once: true,
          },
        });
      });
    }, scope);

    return () => ctx.revert();
  }, [containerRef, motionEnabled]);
}

export { gsap, ScrollTrigger };

