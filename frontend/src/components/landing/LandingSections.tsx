"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { bindGentleScrollReveal, ensureGSAP, gsap, useMotionEnabled } from "../../lib/gsap";
import { CarouselItem, HorizontalScrollSection, SectionHeading } from "./HorizontalScrollSection";
import { FEATURE_PHOTOS, landingAsset, ROLE_PHOTOS, STATUS_PHOTOS } from "./landingPhotos";
import type { LandingSectionProps } from "../../types/components/landing/LandingSections";

const CARD =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm";
const BODY = "text-sm text-slate-600 dark:text-slate-400 leading-relaxed";

const STATUS_BARS = ["bg-emerald-400", "bg-amber-400", "bg-rose-400", "bg-sky-400"];

export function QuickFacts({ landing }: LandingSectionProps) {
  return (
    <section data-gsap="stagger-group" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {landing.quickFacts.map((f) => (
        <div key={f.title} data-gsap-item="" className={`${CARD} border-l-4 border-l-[#ff66c4] p-6`}>
          <h3 className="font-bold text-lg mb-1">{f.title}</h3>
          <p className={BODY}>{f.desc}</p>
        </div>
      ))}
    </section>
  );
}

export function FeatureGrid({ landing }: LandingSectionProps) {
  return (
    <HorizontalScrollSection eyebrow={landing.featuresEyebrow} title={landing.featuresTitle}>
      {landing.features.map((f, i) => (
        <CarouselItem key={f.title}>
          <article className={CARD}>
            <div className="mb-5 overflow-hidden rounded-xl">
              <Image
                src={landingAsset(FEATURE_PHOTOS[i] ?? FEATURE_PHOTOS[0])}
                alt={f.title}
                width={1200}
                height={800}
                className="h-44 w-full object-cover"
              />
            </div>
            <h3 className="font-bold text-base mb-2">{f.title}</h3>
            <p className={BODY}>{f.desc}</p>
          </article>
        </CarouselItem>
      ))}
    </HorizontalScrollSection>
  );
}

export function StepsSection({ landing }: LandingSectionProps) {
  return (
    <HorizontalScrollSection eyebrow={landing.stepsEyebrow} title={landing.stepsTitle}>
      {landing.steps.map((s, i) => (
        <CarouselItem key={s.title}>
          <article className={`${CARD} p-8`}>
            <p className="text-6xl font-extrabold leading-none text-[#ff66c4] mb-6" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </p>
            <h3 className="font-bold text-lg mb-2">{s.title}</h3>
            <p className={BODY}>{s.desc}</p>
          </article>
        </CarouselItem>
      ))}
    </HorizontalScrollSection>
  );
}

export function RolesSection({ landing }: LandingSectionProps) {
  return (
    <HorizontalScrollSection eyebrow={landing.rolesEyebrow} title={landing.rolesTitle}>
      {landing.roles.map((r, i) => (
        <CarouselItem key={r.name}>
          <article className={CARD}>
            <div className="mb-5 overflow-hidden rounded-xl">
              <Image
                src={landingAsset(ROLE_PHOTOS[i] ?? ROLE_PHOTOS[0])}
                alt={r.name}
                width={1200}
                height={800}
                className="h-48 w-full object-cover"
              />
            </div>
            <h3 className="font-bold text-lg leading-tight">{r.name}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">{r.desc}</p>
            <ul className="space-y-2.5">
              {r.points.map((p) => (
                <li key={p} className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff66c4]" aria-hidden="true" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </article>
        </CarouselItem>
      ))}
    </HorizontalScrollSection>
  );
}

export function StatusSection({ landing }: LandingSectionProps) {
  return (
    <HorizontalScrollSection eyebrow={landing.statusesEyebrow} title={landing.statusesTitle}>
      {landing.statuses.map((s, i) => (
        <CarouselItem key={s.name}>
          <article className={`${CARD} relative overflow-hidden pt-6`}>
            <div className={`absolute inset-x-0 top-0 h-1.5 ${STATUS_BARS[i]}`} />
            <div className="mb-5 overflow-hidden rounded-xl">
              <Image
                src={landingAsset(STATUS_PHOTOS[i] ?? STATUS_PHOTOS[0])}
                alt={s.name}
                width={1200}
                height={800}
                className="h-40 w-full object-cover"
              />
            </div>
            <h3 className="font-bold text-base mb-2">{s.name}</h3>
            <p className={BODY}>{s.desc}</p>
          </article>
        </CarouselItem>
      ))}
    </HorizontalScrollSection>
  );
}

export function StackSection({ landing }: LandingSectionProps) {
  return (
    <section data-gsap="reveal-up" className="mt-24 rounded-3xl bg-slate-900 dark:bg-slate-900/70 border border-slate-800 text-white p-8 md:p-12">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#ff66c4] mb-3">{landing.stackEyebrow}</p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-4">{landing.stackTitle}</h2>
          <p className="text-slate-300 leading-relaxed">{landing.stackDesc}</p>
        </div>
        <div data-gsap="stagger-group" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {landing.stackItems.map((t) => (
            <div key={t.title} data-gsap-item="" className="rounded-2xl bg-white/5 border border-white/10 p-5 border-t-4 border-t-[#ff66c4]">
              <h3 className="font-semibold text-sm mb-1">{t.title}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{t.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FaqAccordionBlock({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  const blockRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const iconBadgeRef = useRef<HTMLSpanElement>(null);
  const iconRef = useRef<SVGSVGElement>(null);
  const panelId = useId();
  const motionEnabled = useMotionEnabled();

  useEffect(() => {
    const block = blockRef.current;
    if (!motionEnabled || !block) return;
    ensureGSAP();
    const ctx = gsap.context(() => {
      bindGentleScrollReveal(block, block);
    }, block);
    return () => ctx.revert();
  }, [motionEnabled]);

  useEffect(() => {
    const el = contentRef.current;
    const icon = iconRef.current;
    if (!el) return;

    if (!motionEnabled) {
      el.style.height = open ? "auto" : "0px";
      el.style.opacity = open ? "1" : "0";
      if (icon) icon.style.transform = open ? "rotate(180deg)" : "rotate(0deg)";
      return;
    }

    ensureGSAP();
    gsap.killTweensOf(el);
    if (icon) {
      gsap.to(icon, { rotate: open ? 180 : 0, duration: 0.26, ease: "power2.out" });
    }
    if (open) {
      gsap.fromTo(
        el,
        { height: el.offsetHeight, opacity: el.offsetHeight > 0 ? 1 : 0 },
        {
          height: "auto",
          opacity: 1,
          duration: 0.32,
          ease: "power2.out",
          clearProps: "height",
        },
      );
    } else {
      gsap.to(el, {
        height: 0,
        opacity: 0,
        duration: 0.24,
        ease: "power2.inOut",
      });
    }
  }, [open, motionEnabled]);

  const handleHover = (entering: boolean) => {
    if (!motionEnabled) return;
    ensureGSAP();
    if (blockRef.current) {
      gsap.to(blockRef.current, {
        y: entering ? -1.5 : 0,
        duration: 0.2,
        ease: "power1.out",
      });
    }
    if (iconBadgeRef.current) {
      gsap.to(iconBadgeRef.current, {
        scale: entering ? 1.05 : 1,
        duration: 0.2,
        ease: "power1.out",
      });
    }
  };

  const handleToggle = () => {
    if (motionEnabled && blockRef.current) {
      ensureGSAP();
      gsap.fromTo(
        blockRef.current,
        { scale: 0.996 },
        { scale: 1, duration: 0.22, ease: "power2.out" },
      );
    }
    setOpen((prev) => !prev);
  };

  return (
    <div
      ref={blockRef}
      onMouseEnter={() => handleHover(true)}
      onMouseLeave={() => handleHover(false)}
      className={`rounded-2xl bg-white dark:bg-slate-900 border px-6 py-4 transition-colors duration-200 hover:border-[#ff66c4]/70 hover:shadow-md ${
        open
          ? "border-[#ff66c4]/70 shadow-md dark:border-pink-800/70"
          : "border-slate-200 dark:border-slate-800 shadow-sm"
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={handleToggle}
        className="group flex w-full cursor-pointer items-center justify-between gap-4 text-left font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] rounded-lg"
      >
        <span className="transition-colors group-hover:text-[#fa1fa6]">{question}</span>
        <span
          ref={iconBadgeRef}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pink-50 text-[#fa1fa6] transition-colors group-hover:bg-[#ff66c4] group-hover:text-white dark:bg-pink-950/50"
        >
          <svg
            ref={iconRef}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-4 w-4"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      <div
        ref={contentRef}
        id={panelId}
        style={{ height: 0, opacity: 0, overflow: "hidden" }}
        aria-hidden={!open}
      >
        <p className={`pt-3 ${BODY}`}>{answer}</p>
      </div>
    </div>
  );
}

export function FaqSection({ landing }: LandingSectionProps) {
  return (
    <section className="mt-24">
      <SectionHeading eyebrow={landing.faqEyebrow} title={landing.faqTitle} />
      <div className="space-y-3">
        {landing.faq.map((item) => (
          <FaqAccordionBlock key={item.q} question={item.q} answer={item.a} />
        ))}
      </div>
    </section>
  );
}
