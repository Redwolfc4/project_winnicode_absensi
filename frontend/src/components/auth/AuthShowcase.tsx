"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type ShowcaseTab = "signin" | "signup";

const SLIDES = [
  {
    src: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1600&q=80",
  },
  {
    src: "https://images.unsplash.com/photo-1600880292203-757bb62b4baf?auto=format&fit=crop&w=1600&q=80",
  },
  {
    src: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1600&q=80",
  },
] as const;

const FALLBACK_SRC = "/img/authentication_home.svg";
const SLIDE_INTERVAL_MS = 6000;

export default function AuthShowcase({ activeTab }: { activeTab: ShowcaseTab }) {
  const [slideState, setSlideState] = useState({ tab: activeTab, counter: 0 });
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failed, setFailed] = useState<boolean[]>(() => SLIDES.map(() => false));
  const base = activeTab === "signin" ? 0 : 1;
  const current = (base + slideState.counter) % SLIDES.length;

  if (slideState.tab !== activeTab) {
    setSlideState({ tab: activeTab, counter: 0 });
  }

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mediaQuery.matches);
    sync();
    mediaQuery.addEventListener("change", sync);
    return () => mediaQuery.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    if (paused || hidden || reducedMotion) return;
    const timer = window.setInterval(() => {
      setSlideState((state) => ({ ...state, counter: state.counter + 1 }));
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [activeTab, paused, hidden, reducedMotion]);

  return (
    <aside
      aria-hidden="true"
      className="relative hidden overflow-hidden lg:block"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="absolute inset-0 bg-gradient-to-br from-pink-100 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />
      <div className="absolute inset-6 overflow-hidden rounded-3xl shadow-2xl ring-1 ring-slate-200/60 dark:ring-slate-800/60">
        {SLIDES.map((slide, index) => {
          const src = failed[index] ? FALLBACK_SRC : slide.src;
          const isActive = index === current;
          return (
            <div
              key={slide.src}
              className={`absolute inset-0 transition-all duration-700 ease-out motion-reduce:transition-none ${
                isActive ? "scale-100 opacity-100" : "scale-105 opacity-0"
              }`}
            >
              <Image
                src={src}
                alt=""
                fill
                sizes="50vw"
                className="object-cover"
                loading={index === base ? "eager" : "lazy"}
                unoptimized={failed[index]}
                onError={() =>
                  setFailed((prev) =>
                    prev.map((value, itemIndex) =>
                      itemIndex === index ? true : value,
                    ),
                  )
                }
              />
            </div>
          );
        })}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/20 via-transparent to-transparent" />
      </div>
    </aside>
  );
}
