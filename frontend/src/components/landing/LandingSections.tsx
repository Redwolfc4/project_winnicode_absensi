import type { Dictionary } from "../../languages";
import { FeatureArt, RoleArt, StatusArt } from "./LandingArt";
import { CarouselItem, HorizontalScrollSection, SectionHeading } from "./HorizontalScrollSection";

type Landing = Dictionary["landing"];

const CARD =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm";
const BODY = "text-sm text-slate-600 dark:text-slate-400 leading-relaxed";

const STATUS_BARS = ["bg-emerald-400", "bg-amber-400", "bg-rose-400", "bg-sky-400"];

export function QuickFacts({ landing }: { landing: Landing }) {
  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {landing.quickFacts.map((f) => (
        <div key={f.title} className={`${CARD} border-l-4 border-l-[#ff66c4] p-6`}>
          <h3 className="font-bold text-lg mb-1">{f.title}</h3>
          <p className={BODY}>{f.desc}</p>
        </div>
      ))}
    </section>
  );
}

export function FeatureGrid({ landing }: { landing: Landing }) {
  return (
    <HorizontalScrollSection eyebrow={landing.featuresEyebrow} title={landing.featuresTitle}>
      {landing.features.map((f, i) => (
        <CarouselItem key={f.title}>
          <article className={CARD}>
            <div className="mb-5">
              <FeatureArt index={i} label={f.title} />
            </div>
            <h3 className="font-bold text-base mb-2">{f.title}</h3>
            <p className={BODY}>{f.desc}</p>
          </article>
        </CarouselItem>
      ))}
    </HorizontalScrollSection>
  );
}

export function StepsSection({ landing }: { landing: Landing }) {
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

export function RolesSection({ landing }: { landing: Landing }) {
  return (
    <HorizontalScrollSection eyebrow={landing.rolesEyebrow} title={landing.rolesTitle}>
      {landing.roles.map((r, i) => (
        <CarouselItem key={r.name}>
          <article className={CARD}>
            <div className="mb-5">
              <RoleArt index={i} label={r.name} />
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

export function StatusSection({ landing }: { landing: Landing }) {
  return (
    <HorizontalScrollSection eyebrow={landing.statusesEyebrow} title={landing.statusesTitle}>
      {landing.statuses.map((s, i) => (
        <CarouselItem key={s.name}>
          <article className={`${CARD} relative overflow-hidden pt-6`}>
            <div className={`absolute inset-x-0 top-0 h-1.5 ${STATUS_BARS[i]}`} />
            <div className="mb-5">
              <StatusArt index={i} label={s.name} />
            </div>
            <h3 className="font-bold text-base mb-2">{s.name}</h3>
            <p className={BODY}>{s.desc}</p>
          </article>
        </CarouselItem>
      ))}
    </HorizontalScrollSection>
  );
}

export function StackSection({ landing }: { landing: Landing }) {
  return (
    <section className="mt-24 rounded-3xl bg-slate-900 dark:bg-slate-900/70 border border-slate-800 text-white p-8 md:p-12">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#ff66c4] mb-3">{landing.stackEyebrow}</p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-4">{landing.stackTitle}</h2>
          <p className="text-slate-300 leading-relaxed">{landing.stackDesc}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {landing.stackItems.map((t) => (
            <div key={t.title} className="rounded-2xl bg-white/5 border border-white/10 p-5 border-t-4 border-t-[#ff66c4]">
              <h3 className="font-semibold text-sm mb-1">{t.title}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{t.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FaqSection({ landing }: { landing: Landing }) {
  return (
    <section className="mt-24">
      <SectionHeading eyebrow={landing.faqEyebrow} title={landing.faqTitle} />
      <div className="space-y-3">
        {landing.faq.map((item) => (
          <details
            key={item.q}
            className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-6 py-4 shadow-sm open:shadow-md"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
              {item.q}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-[#fa1fa6] transition-transform group-open:rotate-180"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <p className={`mt-3 ${BODY}`}>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
