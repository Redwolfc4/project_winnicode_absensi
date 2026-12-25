import Image from "next/image";
import {
  BRAND,
  COLLABORATOR_LOGOS,
  STECHX_COMPANY,
  WINNICODE_COMPANY,
} from "../../data";
import type { LandingFooterProps } from "../../types/components/landing/LandingFooter";

export default function LandingFooter({ text }: LandingFooterProps) {
  const year = new Date().getFullYear();
  const linkClass =
    "text-slate-600 dark:text-gray-400 hover:text-[#fa1fa6] dark:hover:text-[#ff66c4] transition-colors text-sm";
  const titleClass = "text-slate-900 dark:text-white font-semibold text-base mb-5";

  return (
    <footer className="w-full mt-20 bg-slate-100 dark:bg-black border-t border-slate-200 dark:border-gray-800 transition-colors duration-300">
      <div className="mx-4 sm:mx-6 md:mx-10 lg:mx-16 pt-14 pb-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-12 mb-14">
          <div>
            <div className="mb-5">
              <Image
                src={BRAND.wordmarkSrc}
                alt={`${BRAND.name} logo`}
                width={1586}
                height={446}
                className="h-16 w-auto sm:h-20"
              />
            </div>
            <p className="text-slate-600 dark:text-gray-400 text-sm leading-relaxed mb-4">
              {text.tagline}
            </p>
            <p className="text-slate-500 dark:text-gray-500 text-xs leading-relaxed">{text.naungan}</p>
          </div>

          <div>
            <h4 className={titleClass}>{text.appTitle}</h4>
            <ul className="space-y-3.5">
              <li>
                <a href="/sign-in" className={linkClass}>
                  {text.linkSignIn}
                </a>
              </li>
              <li>
                <a href="/dashboard" className={linkClass}>
                  {text.linkDashboard}
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h4 className={titleClass}>{text.collaboratorsTitle}</h4>
            <div className="space-y-5">
              <div className="inline-block rounded-lg bg-white p-2">
                <Image
                  src={WINNICODE_COMPANY.logoSrc}
                  alt={WINNICODE_COMPANY.name}
                  width={807}
                  height={270}
                className="h-14 w-auto sm:h-16"
                />
              </div>
              <div>
                <Image
                  src={COLLABORATOR_LOGOS.stechx}
                  alt={`${STECHX_COMPANY.name} logo`}
                  width={48}
                  height={48}
                  className="h-12 w-12 rounded-xl"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-gray-400 leading-relaxed">
                {text.naungan}
              </p>
            </div>
          </div>

          <div>
            <h4 className={titleClass}>{text.locationTitle}</h4>
            <a
              href={STECHX_COMPANY.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-500 dark:text-gray-500 text-sm leading-relaxed hover:text-[#fa1fa6] transition-colors"
            >
              {STECHX_COMPANY.address}
            </a>
            <div className="relative mt-4 h-48 overflow-hidden rounded-xl border border-slate-200 dark:border-gray-800">
              <iframe
                title={`Peta lokasi ${STECHX_COMPANY.name}`}
                src={`https://www.google.com/maps?q=${encodeURIComponent(STECHX_COMPANY.address)}&z=17&output=embed`}
                className="-mt-10 h-60 w-full"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-full"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-9 w-9 drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]"
                  fill="#ff66c4"
                  stroke="#ffffff"
                  strokeWidth="1.4"
                >
                  <path d="M12 22s-7-5.6-7-11.2C5 6.9 8.1 4 12 4s7 2.9 7 6.8C19 16.4 12 22 12 22Z" />
                  <circle cx="12" cy="10.6" r="2.7" fill="#ffffff" stroke="none" />
                </svg>
              </span>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-gray-800 pt-8 flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-4 text-xs sm:text-sm text-slate-500 dark:text-gray-500">
          <p>
            © {year} {BRAND.name}. {text.rights}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="inline-flex items-center rounded-md bg-white p-1">
              <Image
                src={WINNICODE_COMPANY.logoSrc}
                alt={WINNICODE_COMPANY.name}
                width={807}
                height={270}
                className="h-4 w-auto"
              />
            </span>
            <span>·</span>
            <Image
              src={COLLABORATOR_LOGOS.stechx}
              alt={`${STECHX_COMPANY.name} logo`}
              width={24}
              height={24}
              className="h-6 w-6 rounded-md"
            />
            <span>{STECHX_COMPANY.name}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
