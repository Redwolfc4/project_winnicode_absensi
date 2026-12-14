"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { getDictionary } from "../../../languages";
import { apiFetch } from "../../../lib/api";
import { useLanguage } from "../../../lib/useLanguage";

export default function ForgetPasswordPage() {
  const router = useRouter();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.forget;
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [jobs, setJobs] = useState("Magang");
  const [token, setToken] = useState("");
  const [otp, setOtp] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ token: string; msg: string; otp_preview?: string }>(
        "/api/auth/forget",
        {
          method: "POST",
          body: JSON.stringify({ email, jobs }),
        }
      );
      setToken(res.token);
      setMsg(`${res.msg}${res.otp_preview ? ` (${t.otpDev}: ${res.otp_preview})` : ""}`);
      setStep(2);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ msg: string }>("/api/auth/forget/otp", {
        method: "POST",
        body: JSON.stringify({ token, otp, password_baru: passwordBaru }),
      });
      setMsg(res.msg);
      setTimeout(() => router.push("/sign-in"), 1200);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 shadow-lg">
        <h1 className="text-xl font-bold mb-2">{t.title}</h1>
        <p className="text-sm text-slate-500 mb-5">
          {step === 1 ? t.step1Desc : t.step2Desc}
        </p>

        {msg && (
          <div className="mb-4 rounded-xl bg-emerald-50 text-emerald-700 p-3 text-sm">
            {msg}
          </div>
        )}
        {err && (
          <div className="mb-4 rounded-xl bg-rose-50 text-rose-700 p-3 text-sm">
            {err}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
            />
            <select
              value={jobs}
              onChange={(e) => setJobs(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
            >
              <option value="Magang">Magang</option>
              <option value="Karyawan">Karyawan</option>
            </select>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2.5 text-sm font-semibold transition"
            >
              {t.sendOtp}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            <input
              type="text"
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder={t.otpPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
            />
            <input
              type="password"
              required
              value={passwordBaru}
              onChange={(e) => setPasswordBaru(e.target.value)}
              placeholder={t.newPasswordPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2.5 text-sm font-semibold transition"
            >
              {t.resetPassword}
            </button>
          </form>
        )}

        <div className="mt-4 text-center">
          <Link href="/sign-in" className="text-xs text-[#fa1fa6] hover:underline">
            {t.back}
          </Link>
        </div>
      </div>
    </div>
  );
}
