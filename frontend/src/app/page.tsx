"use client";

import Image from "next/image";
import Link from "next/link";
import { BRAND } from "../data";
import { getDictionary, LANGUAGES, type Language } from "../languages";
import LandingFooter from "../components/landing/LandingFooter";
import { HeroIllustration } from "../components/landing/LandingHero";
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
import { useLanguage } from "../lib/useLanguage";
import { useAppStore } from "../store/useAppStore";

export default function HomePage() {
  const language = useLanguage();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const dict = getDictionary(language);
  const landing = dict.landing;

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-gradient-to-b from-pink-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <header className="mx-2 px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <Image
          src={BRAND.wordmarkSrc}
          alt={BRAND.name}
          width={1586}
          height={446}
          priority
          className="h-14 w-auto sm:h-16 lg:h-20"
        />
        <div className="ml-auto flex items-center gap-3">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            aria-label={dict.shell.language}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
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
            <span className="inline-block rounded-full bg-pink-100 text-[#fa1fa6] dark:bg-pink-950/60 dark:text-pink-300 px-3.5 py-1 text-xs font-semibold mb-5">
              {landing.badge}
            </span>
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight leading-[1.1] mb-6">
              {landing.titlePrefix}
              <span className="text-[#ff66c4] whitespace-nowrap">{landing.titleHighlight}</span>
            </h1>
            <p className="text-lg text-slate-600 dark:text-slate-300 mb-8 leading-relaxed">
              {landing.description}
            </p>
            <div className="flex flex-wrap gap-3">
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
          </div>
          <HeroIllustration className="w-full h-auto drop-shadow-xl" />
        </section>

        <QuickFacts landing={landing} />
        <FeatureGrid landing={landing} />
        <StepsSection landing={landing} />
        <RolesSection landing={landing} />
        <StatusSection landing={landing} />
        <StackSection landing={landing} />
        <FaqSection landing={landing} />

        <section className="mt-24 rounded-3xl bg-gradient-to-r from-[#ff66c4] to-[#fa1fa6] text-white p-8 md:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6 shadow-lg">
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
