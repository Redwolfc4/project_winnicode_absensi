"use client";

import { useMutation } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import { BRAND, JOB_ROLES } from "../../data";
import { getDictionary } from "../../languages";
import { apiFetch } from "../../lib/api";
import { useGsapReveal } from "../../lib/gsap";
import { toFieldErrors } from "../../lib/validation";
import { toast } from "../../lib/toast";
import { useLanguage } from "../../lib/useLanguage";
import FormField, { fieldInputClass } from "../../components/ui/FormField";
import SelectField from "../../components/ui/SelectField";
import AuthShowcase from "../../components/auth/AuthShowcase";
import SupportChatBubble from "../../components/SupportChatBubble";
import {
  SignInRequestSchema,
  SignInResponseDtoSchema,
  fromSignInResponse,
  type SignInRequestDto,
} from "../../dto";
import type { FieldErrors } from "../../types/lib/schemas";

export default function SignInPage() {
  const cardRef = useRef<HTMLDivElement>(null);
  useGsapReveal(cardRef);
  const router = useRouter();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.signIn;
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

  const signInMutation = useMutation({
    // Kegagalan login tetap ditampilkan sebagai toast error lewat handler global.
    mutationFn: async (payload: SignInRequestDto) =>
      fromSignInResponse(
        await apiFetch("/api/auth/sign-in", {
          method: "POST",
          body: JSON.stringify(payload),
        }, SignInResponseDtoSchema),
      ),
    onSuccess: (res) => {
      // Sesi disimpan sebagai cookie HttpOnly oleh server; JS tidak menyimpan token.
      // Toast sukses eksplisit (handler global MutationCache juga menampilkannya; toast store men-dedupe pesan yang sama).
      if (res.message) toast.success(res.message);
      const target =
        res.redirect && res.redirect.startsWith("/") && !res.redirect.startsWith("//")
          ? res.redirect
          : "/dashboard";
      router.push(target);
    },
  });

  const handleSignIn = (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    const parsed = SignInRequestSchema.safeParse({ email, password, jobs });
    if (!parsed.success) {
      const errors = toFieldErrors(parsed.error);
      setFieldErrors(errors);
      const firstError = Object.values(errors)[0];
      if (firstError) toast.warning(firstError);
      return;
    }
    signInMutation.mutate(parsed.data);
  };

  const busy = signInMutation.isPending;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-pink-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4 sm:p-6 lg:grid lg:grid-cols-2 lg:items-stretch lg:p-0">
      <div ref={cardRef} className="w-full max-w-xl p-8 sm:p-10 lg:self-center lg:justify-self-center">
        <div data-gsap="hero-item" className="mb-6 flex justify-center">
          <Link href="/" aria-label={BRAND.name} className="inline-flex">
            <Image
              src={BRAND.wordmarkSrc}
              alt={BRAND.name}
              width={1586}
              height={446}
              loading="eager"
              className="h-12 w-auto sm:h-14"
            />
          </Link>
        </div>

        <form data-gsap="hero-item" onSubmit={handleSignIn} noValidate className="space-y-5">
          <FormField label={dict.common.email} htmlFor="signin-email" required hint={dict.forms.help.email} error={fieldErrors.email}>
            <input
              id="signin-email"
              type="email"
              required

              value={email}
              onChange={(e) => { setEmail(e.target.value); clearFieldError("email"); }}
              placeholder={t.emailPlaceholder}
              className={fieldInputClass(!!fieldErrors.email, "", "lg")}
            />
          </FormField>
          <FormField label={dict.common.password} htmlFor="signin-password" required hint={dict.forms.help.password} error={fieldErrors.password}>
            <input
              id="signin-password"
              type="password"
              required

              value={password}
              onChange={(e) => { setPassword(e.target.value); clearFieldError("password"); }}
              placeholder={t.passwordPlaceholder}
              className={fieldInputClass(!!fieldErrors.password, "", "lg")}
            />
          </FormField>
          <FormField label={t.roleLabel} htmlFor="signin-jobs" required hint={dict.forms.help.jobs} error={fieldErrors.jobs}>
            <SelectField
              id="signin-jobs"
              selectSize="lg"
              hasError={!!fieldErrors.jobs}
              value={jobs}
              onChange={(e) => { setJobs(e.target.value); clearFieldError("jobs"); }}
            >
              {JOB_ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </SelectField>
          </FormField>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] disabled:opacity-60 text-white py-3.5 text-base font-semibold shadow-sm transition"
          >
            {busy ? t.submittingSignIn : t.submitSignIn}
          </button>
          <div className="text-right">
            <Link
              href="/sign-in/forget"
              className="text-sm font-medium text-[#fa1fa6] hover:underline"
            >
              {t.forgotPassword}
            </Link>
          </div>
        </form>
      </div>

      <AuthShowcase />
      <SupportChatBubble />
    </div>
  );
}
