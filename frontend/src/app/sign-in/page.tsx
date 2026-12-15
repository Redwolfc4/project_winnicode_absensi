"use client";

import { useMutation } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { BRAND, JOB_ROLES } from "../../data";
import { getDictionary } from "../../languages";
import { apiFetch } from "../../lib/api";
import { toFieldErrors } from "../../lib/validation";
import { useLanguage } from "../../lib/useLanguage";
import FormField, { fieldInputClass } from "../../components/ui/FormField";
import { toast } from "sonner";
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

  const busy = signInMutation.isPending;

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
      </div>

      <AuthShowcase />
      <SupportChatBubble />
    </div>
  );
}
