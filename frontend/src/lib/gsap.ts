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

/** Binds a gentle ScrollTrigger onEnter/onLeave transition with shallow offset so elements never vanish. */
export function bindGentleScrollReveal(trigger: HTMLElement, targets: gsap.TweenTarget, stagger = 0) {
  const show = (fromY: number) =>
    gsap.fromTo(
      targets,
      { y: fromY, opacity: 0.5 },
      {
        y: 0,
        opacity: 1,
        duration: 0.45,
        stagger,
        ease: "power2.out",
        overwrite: "auto",
        clearProps: "transform",
      },
    );

  const softLeave = (toY: number) =>
    gsap.to(targets, {
      y: toY,
      opacity: 0.65,
      duration: 0.3,
      ease: "power1.out",
      overwrite: "auto",
    });

  ScrollTrigger.create({
    trigger,
    start: "top 95%",
    end: "bottom 5%",
    onEnter: () => show(10),
    onEnterBack: () => show(-8),
    onLeave: () => softLeave(-6),
    onLeaveBack: () => softLeave(8),
  });
}

/**
 * Applies coordinated GSAP entrance and gentle ScrollTrigger transitions inside containerRef.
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
          y: 14,
          opacity: 0,
          duration: 0.55,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
        });
      }

      const heroMedia = scope.querySelectorAll<HTMLElement>('[data-gsap="hero-media"]');
      if (heroMedia.length > 0) {
        gsap.from(heroMedia, {
          scale: 0.97,
          y: 12,
          opacity: 0,
          duration: 0.65,
          delay: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
        });
      }

      scope.querySelectorAll<HTMLElement>('[data-gsap="stagger-group"]').forEach((group) => {
        const items = group.querySelectorAll<HTMLElement>('[data-gsap-item]');
        if (items.length > 0) {
          bindGentleScrollReveal(group, items, 0.05);
        }
      });

      scope.querySelectorAll<HTMLElement>('[data-gsap="reveal-up"]').forEach((el) => {
        bindGentleScrollReveal(el, el);
      });
    }, scope);

    return () => ctx.revert();
  }, [containerRef, motionEnabled]);
}

export { gsap, ScrollTrigger };
