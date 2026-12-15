"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AUTH_SHOWCASE_SLIDES as SLIDES } from "../../data";
import { getDictionary } from "../../languages";
import { isMotionReduced, subscribeMotion } from "../../lib/motion";
import { useLanguage } from "../../lib/useLanguage";
import type {
  AuthShowcaseProps,
  ShowcaseDir,
} from "../../types/components/auth/AuthShowcase";

export type { ShowcaseTab } from "../../types/components/auth/AuthShowcase";

const FALLBACK_SRC = "/img/authentication_home.svg";
const SLIDE_INTERVAL_MS = 6000;
const SLIDE_ANIMATION_MS = 700;

const dirOf = (from: number, to: number): ShowcaseDir => {
  if (from === to) return 1;
  const delta = (to - from + SLIDES.length) % SLIDES.length;
  return delta <= SLIDES.length / 2 ? 1 : -1;
};

export default function AuthShowcase({ activeTab }: AuthShowcaseProps) {
  const language = useLanguage();
  const dict = getDictionary(language);
  const [state, setState] = useState({
    tab: activeTab,
    index: activeTab === "signin" ? 0 : 1,
    prev: null as number | null,
    dir: 1 as ShowcaseDir,
  });
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeMotion, isMotionReduced, () => false);
  const [failed, setFailed] = useState<boolean[]>(() => SLIDES.map(() => false));
  const base = activeTab === "signin" ? 0 : 1;
  const current = state.index;

  if (state.tab !== activeTab) {
    const next = activeTab === "signin" ? 0 : 1;
    setState({
      tab: activeTab,
      index: next,
      prev: state.index === next ? null : state.index,
      dir: dirOf(state.index, next),
    });
  }

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    if (paused || hidden || reducedMotion) return;
    const timer = window.setInterval(() => {
      setState((s) => ({
        ...s,
        prev: s.index,
        dir: 1,
        index: (s.index + 1) % SLIDES.length,
      }));
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [state.index, state.tab, paused, hidden, reducedMotion]);

  useEffect(() => {
    if (state.prev === null) return;
    const timer = window.setTimeout(() => {
      setState((s) => ({ ...s, prev: null }));
    }, SLIDE_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [state.prev, state.index, state.tab]);

  const goTo = (index: number) => {
    setState((s) =>
      s.index === index
        ? s
        : {
            ...s,
            tab: activeTab,
            index,
            prev: s.index,
            dir: dirOf(s.index, index),
          },
    );
  };

  return (
    <aside
      className="relative hidden overflow-hidden lg:block"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="absolute inset-0 bg-gradient-to-br from-pink-100 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />
      <div className="absolute inset-6 overflow-hidden rounded-3xl shadow-2xl ring-1 ring-slate-200/60 dark:ring-slate-800/60">
        {SLIDES.map((slide, index) => {
          const src = failed[index] ? FALLBACK_SRC : slide.src;
          const isActive = index === current;
          const isPrev = index === state.prev;
          const visible = isActive || isPrev;
          let animClass = "";
          if (visible && !reducedMotion) {
            if (isActive) {
              animClass = state.dir === 1 ? "showcase-in-right" : "showcase-in-left";
            } else {
              animClass = state.dir === 1 ? "showcase-out-right" : "showcase-out-left";
            }
          }
          return (
            <div
              key={slide.src}
              className={`absolute inset-0 ${
                visible ? "opacity-100" : "opacity-0"
              } ${animClass} ${isActive ? "z-10" : "z-0"}`}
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
        <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
          {SLIDES.map((slide, index) => (
            <button
              key={slide.src}
              type="button"
              onClick={() => goTo(index)}
              aria-label={`${dict.common.slide} ${index + 1}`}
              aria-current={index === current}
              className={`h-2 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-all duration-500 ease-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                index === current
                  ? "w-6 bg-white"
                  : "w-2 bg-white/50 hover:bg-white/80"
              }`}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}
