import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-pink-50 dark:bg-slate-950">
      <h1 className="text-5xl font-bold text-[#fa1fa6]">404</h1>
      <p className="text-slate-700 dark:text-slate-300">Halaman yang Anda cari tidak ditemukan.</p>
      <Link href="/" className="text-sm font-medium text-[#fa1fa6] hover:underline">
        Kembali ke beranda
      </Link>
    </main>
  );
}
