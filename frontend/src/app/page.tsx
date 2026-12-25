"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { BRAND } from "../data";
import { getDictionary, LANGUAGES, type Language } from "../languages";
import { useGsapReveal } from "../lib/gsap";
import LandingFooter from "../components/landing/LandingFooter";
import { HERO_PHOTO, landingAsset } from "../components/landing/landingPhotos";
import {
  FaqSection,
  FeatureGrid,
  QuickFacts,
  RolesSection,
  StackSection,
  StatusSection,
  StepsSection,
} from "../components/landing/LandingSections";
import SupportChatBubble from "../components/SupportChatBubble";
import LanguageSelect from "../components/ui/LanguageSelect";
import { useLanguage } from "../lib/useLanguage";
import { useAppStore } from "../store/useAppStore";

export default function HomePage() {
  const pageRef = useRef<HTMLDivElement>(null);
  useGsapReveal(pageRef);
  const language = useLanguage();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const dict = getDictionary(language);
  const landing = dict.landing;

  return (
    <div ref={pageRef} className="min-h-screen w-full overflow-x-clip flex flex-col bg-gradient-to-b from-pink-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <header className="mx-2 px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-center gap-3">
          <Image
            src={BRAND.wordmarkSrc}
            alt={BRAND.name}
            width={1586}
            height={446}
            priority
            className="h-14 w-auto sm:h-16 lg:h-20"
          />
          {process.env.NEXT_PUBLIC_APP_ENV === "staging" && (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold tracking-widest text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              STAGING
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <LanguageSelect
            value={language}
            options={LANGUAGES}
            onChange={(code) => setLanguage(code as Language)}
            label={dict.shell.language}
          />
          <Link
            href="/sign-in"
            className="whitespace-nowrap rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white px-3.5 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-sm transition"
          >
            {landing.headerCta}
          </Link>
        </div>
      </header>

      <main className="mx-2 px-6 pb-4 flex-1 min-w-0">
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-center py-14 md:py-20">
          <div>
            <h1 data-gsap="hero-item" className="text-4xl md:text-6xl font-extrabold tracking-tight leading-[1.1] mb-6">
              {landing.titlePrefix}
              <span className="text-[#ff66c4] whitespace-nowrap">{landing.titleHighlight}</span>
            </h1>
            <p data-gsap="hero-item" className="text-lg text-slate-600 dark:text-slate-300 mb-8 leading-relaxed">
              {landing.description}
            </p>
            <div data-gsap="hero-item" className="flex flex-wrap gap-3">
              <Link
                href="/sign-in"
                className="rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white px-6 py-3 font-semibold shadow-md transition"
              >
                {landing.primaryCta}
              </Link>
              <Link
                href="/dashboard"
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-6 py-3 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                {landing.secondaryCta}
              </Link>
            </div>
            <p data-gsap="hero-item" className="mt-5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {landing.footer.naungan}
            </p>
          </div>
          <div data-gsap="hero-media" className="overflow-hidden rounded-3xl shadow-xl">
            <Image
              src={landingAsset(HERO_PHOTO)}
              alt={BRAND.name}
              width={1200}
              height={900}
              priority
              className="h-auto w-full object-cover"
            />
          </div>
        </section>

        <QuickFacts landing={landing} />
        <FeatureGrid landing={landing} />
        <StepsSection landing={landing} />
        <RolesSection landing={landing} />
        <StatusSection landing={landing} />
        <StackSection landing={landing} />
        <FaqSection landing={landing} />

        <section data-gsap="reveal-up" className="mt-24 rounded-3xl bg-gradient-to-r from-[#ff66c4] to-[#fa1fa6] text-white p-8 md:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6 shadow-lg">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-2">{landing.ctaTitle}</h2>
            <p className="text-white/90 leading-relaxed max-w-2xl">{landing.ctaDescription}</p>
          </div>
          <Link
            href="/sign-in"
            className="shrink-0 rounded-xl bg-white text-[#fa1fa6] hover:bg-pink-50 px-6 py-3 font-semibold shadow-md transition text-center"
          >
            {landing.ctaButton}
          </Link>
        </section>
      </main>

      <LandingFooter text={landing.footer} />
      <SupportChatBubble />
    </div>
  );
}
