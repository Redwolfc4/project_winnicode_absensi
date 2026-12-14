"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { JOB_ROLES, SIGNUP_JOB_ROLES } from "../../data";
import { getDictionary } from "../../languages";
import { apiFetch } from "../../lib/api";
import { SignInSchema, SignUpSchema } from "../../lib/schemas";
import { useLanguage } from "../../lib/useLanguage";
import { useAppStore } from "../../store/useAppStore";
import ResponseAlert from "../../components/ResponseAlert";
import AuthShowcase from "../../components/auth/AuthShowcase";
import SupportChatBubble from "../../components/SupportChatBubble";

export default function SignInPage() {
  const router = useRouter();
  const setToken = useAppStore((s) => s.setToken);
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.signIn;
  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobs, setJobs] = useState("Magang");

  const [nama, setNama] = useState("");
  const [departement, setDepartement] = useState("IT");
  const [nik, setNik] = useState("");
  const [noHp, setNoHp] = useState("");
  const [asalSekolah, setAsalSekolah] = useState("");

  const signInMutation = useMutation({
    mutationFn: (payload: { email: string; password: string; jobs: string }) =>
      apiFetch<{ token?: string; msg?: string }>("/api/auth/sign-in", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      if (res.token) setToken(res.token);
      router.push("/dashboard");
    },
    onError: (err: Error) => setMessage({ type: "err", text: err.message }),
  });

  const signUpMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ msg?: string }>("/api/auth/sign-up", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMessage({ type: "ok", text: res.msg || t.signUpSuccess });
      setTab("signin");
    },
    onError: (err: Error) => setMessage({ type: "err", text: err.message }),
  });

  const handleSignIn = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const parsed = SignInSchema.safeParse({ email, password, jobs });
    if (!parsed.success) {
      setMessage({ type: "err", text: parsed.error.issues[0]?.message || dict.common.invalidInput });
      return;
    }
    signInMutation.mutate(parsed.data);
  };

  const handleSignUp = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const parsed = SignUpSchema.safeParse({
      nama,
      email,
      password,
      jobs: jobs === "Karyawan" ? "Karyawan" : "Magang",
      departement,
      nik,
      no_hp: noHp,
      asal_sekolah: asalSekolah,
    });
    if (!parsed.success) {
      setMessage({ type: "err", text: parsed.error.issues[0]?.message || dict.common.invalidInput });
      return;
    }
    signUpMutation.mutate(parsed.data);
  };

  const busy = signInMutation.isPending || signUpMutation.isPending;
  const response =
    message && { type: message.type === "ok" ? "success" : "error", message: message.text } as const;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-pink-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4 sm:p-6 lg:grid lg:grid-cols-2 lg:items-stretch lg:p-0">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-7 lg:self-center lg:justify-self-center">
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#ff66c4] text-white font-bold">
              A
            </span>
            <span className="font-bold text-lg">AbsensiKu</span>
          </Link>
          <span className="text-xs text-slate-400">Rust + Next.js</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-4 text-xs font-semibold">
          {(["signin", "signup"] as const).map((tabKey) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => {
                setTab(tabKey);
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition ${
                tab === tabKey
                  ? "bg-white dark:bg-slate-900 text-[#fa1fa6] shadow-sm"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {tabKey === "signin" ? t.tabSignIn : t.tabSignUp}
            </button>
          ))}
        </div>

        <ResponseAlert response={response ?? null} />

        {tab === "signin" && (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label htmlFor="signin-email" className="block text-xs font-semibold mb-1.5">{dict.common.email}</label>
              <input
                id="signin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#ff66c4]"
              />
            </div>
            <div>
              <label htmlFor="signin-password" className="block text-xs font-semibold mb-1.5">{dict.common.password}</label>
              <input
                id="signin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#ff66c4]"
              />
            </div>
            <div>
              <label htmlFor="signin-jobs" className="block text-xs font-semibold mb-1.5">{t.roleLabel}</label>
              <select
                id="signin-jobs"
                value={jobs}
                onChange={(e) => setJobs(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#ff66c4]"
              >
                {JOB_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-60 text-white py-2.5 text-sm font-semibold shadow-sm transition"
            >
              {busy ? t.submittingSignIn : t.submitSignIn}
            </button>
            <div className="text-right">
              <Link
                href="/sign-in/forget"
                className="text-xs font-medium text-[#fa1fa6] hover:underline"
              >
                {t.forgotPassword}
              </Link>
            </div>
          </form>
        )}

        {tab === "signup" && (
          <form onSubmit={handleSignUp} className="space-y-3">
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder={t.fullNamePlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={dict.common.email}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.passwordMinPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={jobs === "Karyawan" ? "Karyawan" : "Magang"}
                onChange={(e) => setJobs(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                {SIGNUP_JOB_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <input
                type="text"
                value={departement}
                onChange={(e) => setDepartement(e.target.value)}
                placeholder={t.departmentPlaceholder}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={nik}
                onChange={(e) => setNik(e.target.value)}
                placeholder={t.nikPlaceholder}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={noHp}
                onChange={(e) => setNoHp(e.target.value)}
                placeholder={t.phonePlaceholder}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              value={asalSekolah}
              onChange={(e) => setAsalSekolah(e.target.value)}
              placeholder={t.schoolPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition"
            >
              {busy ? t.submittingSignUp : t.submitSignUp}
            </button>
          </form>
        )}
      </div>

      <AuthShowcase activeTab={tab} />
      <SupportChatBubble />
    </div>
  );
}
