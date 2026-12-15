"use client";

import { useEffect } from "react";
import { isMotionReduced } from "../lib/motion";

// Time constant of the exponential chase: larger = slower, smoother trailing.
// Time-based (not per-frame) so the feel stays consistent at any refresh rate.
const TAU_MS = 160;

function canScrollInDirection(el: HTMLElement, deltaY: number): boolean {
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (
      (style.overflowY === "auto" || style.overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight + 1 &&
      ((deltaY > 0 && node.scrollTop < node.scrollHeight - node.clientHeight) ||
        (deltaY < 0 && node.scrollTop > 0))
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

export default function SmoothScroll() {
  useEffect(() => {
    let target = window.scrollY;
    let current = target;
    let raf = 0;
    let lastTime = 0;

    const maxScroll = () =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const tick = (now: number) => {
      const dt = lastTime ? now - lastTime : 16;
      lastTime = now;
      current += (target - current) * (1 - Math.exp(-dt / TAU_MS));
      if (Math.abs(target - current) < 0.5) {
        current = target;
        window.scrollTo(0, current);
        raf = 0;
        lastTime = 0;
        return;
      }
      window.scrollTo(0, current);
      raf = requestAnimationFrame(tick);
    };

    const onWheel = (event: WheelEvent) => {
      if (isMotionReduced()) return;
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (event.target instanceof HTMLElement && canScrollInDirection(event.target, event.deltaY)) {
        return;
      }

      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const next = Math.min(maxScroll(), Math.max(0, target + event.deltaY * unit));
      if (next === target) return;

      event.preventDefault();
      target = next;
      if (!raf) {
        lastTime = 0;
        raf = requestAnimationFrame(tick);
      }
    };

    // Keyboard, scrollbar, and touch scrolling stay native: keep target in sync.
    const onScroll = () => {
      if (!raf) {
        target = window.scrollY;
        current = target;
      }
    };

    const onResize = () => {
      target = Math.min(target, maxScroll());
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return null;
}
