import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import QueryProvider from "../components/QueryProvider";
import SmoothScroll from "../components/SmoothScroll";
import AppToaster from "../components/ui/AppToaster";
import AccessibilityWidget from "../components/AccessibilityWidget";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";

function toUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export const metadata: Metadata = {
  metadataBase: toUrl(siteUrl),
  title: "AbsensiKu — PT. Winnicode Garuda Teknologi",
  description:
    "Sistem manajemen absensi, rekap kehadiran, dan progres tugas karyawan & magang (Go Fiber + Next.js + PostgreSQL).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Terapkan preferensi aksesibilitas sebelum render agar tidak ada kedip tema. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=JSON.parse(localStorage.getItem('absensiku-a11y')||'{}');var t=p.theme||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var h=document.documentElement;h.classList.toggle('dark',d);h.classList.toggle('a11y-large',p.size==='large');h.classList.toggle('a11y-xlarge',p.size==='xlarge');h.classList.toggle('a11y-no-motion',!!p.motion);}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <QueryProvider>
          <SmoothScroll />
          <AppToaster />
          <AccessibilityWidget />
          {children}
        </QueryProvider>
      </body>
    </html>
  );
}
