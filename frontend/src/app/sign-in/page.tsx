"use client";

import { useMutation } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { BRAND, JOB_ROLES, SIGNUP_JOB_ROLES } from "../../data";
import { getDictionary } from "../../languages";
import { apiFetch } from "../../lib/api";
import { toFieldErrors } from "../../lib/validation";
import { useLanguage } from "../../lib/useLanguage";
import FormField, { fieldInputClass } from "../../components/ui/FormField";
import PasswordChecklist from "../../components/ui/PasswordChecklist";
import { toast } from "sonner";
import AuthShowcase from "../../components/auth/AuthShowcase";
import SupportChatBubble from "../../components/SupportChatBubble";
import type { SignInTab } from "../../types/app/sign-in/page";
import {
  ApiMessageDtoSchema,
  SignInRequestSchema,
  SignInResponseDtoSchema,
  SignUpRequestSchema,
  fromApiMessage,
  fromSignInResponse,
  type SignInRequestDto,
  type SignUpRequestDto,
} from "../../dto";
import type { FieldErrors } from "../../types/lib/schemas";

export default function SignInPage() {
  const router = useRouter();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.signIn;
  const [tab, setTab] = useState<SignInTab>("signin");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const clearFieldError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobs, setJobs] = useState("Magang");

  const [nama, setNama] = useState("");
  const [departement, setDepartement] = useState("IT");
  const [nik, setNik] = useState("");
  const [noHp, setNoHp] = useState("");
  const [asalSekolah, setAsalSekolah] = useState("");

  const signInMutation = useMutation({
    mutationFn: async (payload: SignInRequestDto) =>
      fromSignInResponse(
        await apiFetch("/api/auth/sign-in", {
          method: "POST",
          body: JSON.stringify(payload),
        }, SignInResponseDtoSchema),
      ),
    onSuccess: () => {
      // Sesi disimpan sebagai cookie HttpOnly oleh server; JS tidak menyimpan token.
      router.push("/dashboard");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const signUpMutation = useMutation({
    mutationFn: async (payload: SignUpRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/auth/sign-up", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      toast.success(t.signUpSuccess, { description: res.message });
      setFieldErrors({});
      setTab("signin");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleSignIn = (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    const parsed = SignInRequestSchema.safeParse({ email, password, jobs });
    if (!parsed.success) {
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }
    signInMutation.mutate(parsed.data);
  };

  const handleSignUp = (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    const parsed = SignUpRequestSchema.safeParse({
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
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }
    signUpMutation.mutate(parsed.data);
  };

  const busy = signInMutation.isPending || signUpMutation.isPending;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-pink-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4 sm:p-6 lg:grid lg:grid-cols-2 lg:items-stretch lg:p-0">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-7 lg:self-center lg:justify-self-center">
        <div className="mb-6 flex justify-center">
          <Link href="/" aria-label={BRAND.name} className="inline-flex">
            <Image
              src={BRAND.wordmarkSrc}
              alt={BRAND.name}
              width={1586}
              height={446}
              loading="eager"
              className="h-10 w-auto sm:h-11"
            />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-4 text-xs font-semibold">
          {(["signin", "signup"] as const).map((tabKey) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => {
                setTab(tabKey);
                setFieldErrors({});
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

        {tab === "signin" && (
          <form onSubmit={handleSignIn} className="space-y-4">
            <FormField label={dict.common.email} htmlFor="signin-email" required error={fieldErrors.email}>
              <input
                id="signin-email"
                type="email"
                required
                aria-invalid={!!fieldErrors.email}
                aria-describedby={fieldErrors.email ? "signin-email-helper" : undefined}
                value={email}
                onChange={(e) => { setEmail(e.target.value); clearFieldError("email"); }}
                placeholder={t.emailPlaceholder}
                className={fieldInputClass(!!fieldErrors.email)}
              />
            </FormField>
            <FormField label={dict.common.password} htmlFor="signin-password" required error={fieldErrors.password}>
              <input
                id="signin-password"
                type="password"
                required
                aria-invalid={!!fieldErrors.password}
                aria-describedby={fieldErrors.password ? "signin-password-helper" : undefined}
                value={password}
                onChange={(e) => { setPassword(e.target.value); clearFieldError("password"); }}
                placeholder={t.passwordPlaceholder}
                className={fieldInputClass(!!fieldErrors.password)}
              />
            </FormField>
            <FormField label={t.roleLabel} htmlFor="signin-jobs" required error={fieldErrors.jobs}>
              <select
                id="signin-jobs"
                aria-invalid={!!fieldErrors.jobs}
                aria-describedby={fieldErrors.jobs ? "signin-jobs-helper" : undefined}
                value={jobs}
                onChange={(e) => { setJobs(e.target.value); clearFieldError("jobs"); }}
                className={fieldInputClass(!!fieldErrors.jobs, "bg-white dark:bg-slate-900")}
              >
                {JOB_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </FormField>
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
            <FormField label={dict.common.name} htmlFor="signup-nama" required error={fieldErrors.nama}>
              <input
                id="signup-nama"
                type="text"
                required
                aria-invalid={!!fieldErrors.nama}
                aria-describedby={fieldErrors.nama ? "signup-nama-helper" : undefined}
                value={nama}
                onChange={(e) => { setNama(e.target.value); clearFieldError("nama"); }}
                placeholder={t.fullNamePlaceholder}
                className={fieldInputClass(!!fieldErrors.nama)}
              />
            </FormField>
            <FormField label={dict.common.email} htmlFor="signup-email" required error={fieldErrors.email}>
              <input
                id="signup-email"
                type="email"
                required
                aria-invalid={!!fieldErrors.email}
                aria-describedby={fieldErrors.email ? "signup-email-helper" : undefined}
                value={email}
                onChange={(e) => { setEmail(e.target.value); clearFieldError("email"); }}
                placeholder={t.emailPlaceholder}
                className={fieldInputClass(!!fieldErrors.email)}
              />
            </FormField>
            <FormField label={dict.common.password} htmlFor="signup-password" required error={fieldErrors.password}>
              <>
                <input
                  id="signup-password"
                  type="password"
                  required
                  aria-invalid={!!fieldErrors.password}
                  aria-describedby={fieldErrors.password ? "signup-password-helper" : undefined}
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); clearFieldError("password"); }}
                  placeholder={t.passwordMinPlaceholder}
                  className={fieldInputClass(!!fieldErrors.password)}
                />
                <PasswordChecklist password={password} labels={t.passwordRules} />
              </>
            </FormField>
            <div className="grid grid-cols-2 gap-2">
              <FormField label={t.roleLabel} htmlFor="signup-jobs" required error={fieldErrors.jobs}>
                <select
                  id="signup-jobs"
                  aria-invalid={!!fieldErrors.jobs}
                  aria-describedby={fieldErrors.jobs ? "signup-jobs-helper" : undefined}
                  value={jobs === "Karyawan" ? "Karyawan" : "Magang"}
                  onChange={(e) => { setJobs(e.target.value); clearFieldError("jobs"); }}
                  className={fieldInputClass(!!fieldErrors.jobs, "bg-white dark:bg-slate-900")}
                >
                  {SIGNUP_JOB_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </FormField>
              <FormField label={dict.common.department} htmlFor="signup-departement" required error={fieldErrors.departement}>
                <input
                  id="signup-departement"
                  type="text"
                  aria-invalid={!!fieldErrors.departement}
                  aria-describedby={fieldErrors.departement ? "signup-departement-helper" : undefined}
                  value={departement}
                  onChange={(e) => { setDepartement(e.target.value); clearFieldError("departement"); }}
                  placeholder={t.departmentPlaceholder}
                  className={fieldInputClass(!!fieldErrors.departement)}
                />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <FormField label={t.nikLabel} htmlFor="signup-nik" required error={fieldErrors.nik}>
                <input
                  id="signup-nik"
                  type="text"
                  inputMode="numeric"
                  aria-invalid={!!fieldErrors.nik}
                  aria-describedby={fieldErrors.nik ? "signup-nik-helper" : undefined}
                  value={nik}
                  onChange={(e) => { setNik(e.target.value); clearFieldError("nik"); }}
                  placeholder={t.nikPlaceholder}
                  className={fieldInputClass(!!fieldErrors.nik)}
                />
              </FormField>
              <FormField label={t.phoneLabel} htmlFor="signup-nohp" required error={fieldErrors.no_hp}>
                <input
                  id="signup-nohp"
                  type="tel"
                  aria-invalid={!!fieldErrors.no_hp}
                  aria-describedby={fieldErrors.no_hp ? "signup-nohp-helper" : undefined}
                  value={noHp}
                  onChange={(e) => { setNoHp(e.target.value); clearFieldError("no_hp"); }}
                  placeholder={t.phonePlaceholder}
                  className={fieldInputClass(!!fieldErrors.no_hp)}
                />
              </FormField>
            </div>
            <FormField label={t.schoolLabel} htmlFor="signup-asal" required error={fieldErrors.asal_sekolah}>
              <input
                id="signup-asal"
                type="text"
                aria-invalid={!!fieldErrors.asal_sekolah}
                aria-describedby={fieldErrors.asal_sekolah ? "signup-asal-helper" : undefined}
                value={asalSekolah}
                onChange={(e) => { setAsalSekolah(e.target.value); clearFieldError("asal_sekolah"); }}
                placeholder={t.schoolPlaceholder}
                className={fieldInputClass(!!fieldErrors.asal_sekolah)}
              />
            </FormField>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition"
            >
              {busy ? t.submittingSignUp : t.submitSignUp}
            </button>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t.signUpNote}</p>
          </form>
        )}
      </div>

      <AuthShowcase activeTab={tab} />
      <SupportChatBubble />
    </div>
  );
}
