"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { getDictionary } from "../../../languages";
import { apiFetch } from "../../../lib/api";
import { toFieldErrors } from "../../../lib/validation";
import { useLanguage } from "../../../lib/useLanguage";
import FormField, { fieldInputClass } from "../../../components/ui/FormField";
import PasswordChecklist from "../../../components/ui/PasswordChecklist";
import SelectField from "../../../components/ui/SelectField";
import { toast } from "../../../lib/toast";
import type { ForgetStep } from "../../../types/app/sign-in/forget/page";
import {
  ApiMessageDtoSchema,
  ForgetRequestSchema,
  ForgetResponseDtoSchema,
  ResetPasswordRequestSchema,
  fromApiMessage,
  fromForgetResponse,
} from "../../../dto";
import type { FieldErrors } from "../../../types/lib/schemas";

export default function ForgetPasswordPage() {
  const router = useRouter();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.forget;
  const [step, setStep] = useState<ForgetStep>(1);
  const [email, setEmail] = useState("");
  const [jobs, setJobs] = useState("Magang");
  const [token, setToken] = useState("");
  const [otp, setOtp] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const clearFieldError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    const parsed = ForgetRequestSchema.safeParse({ email, jobs });
    if (!parsed.success) {
      const errors = toFieldErrors(parsed.error);
      setFieldErrors(errors);
      const firstError = Object.values(errors)[0];
      if (firstError) toast.warning(firstError);
      return;
    }
    try {
      const dto = await apiFetch(
        "/api/auth/forget",
        {
          method: "POST",
          body: JSON.stringify(parsed.data),
        },
        ForgetResponseDtoSchema,
      );
      const res = fromForgetResponse(dto);
      setToken(res.resetToken);
      toast.success(res.message);
      setStep(2);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    const parsed = ResetPasswordRequestSchema.safeParse({ otp, password_baru: passwordBaru });
    if (!parsed.success) {
      const errors = toFieldErrors(parsed.error);
      setFieldErrors(errors);
      const firstError = Object.values(errors)[0];
      if (firstError) toast.warning(firstError);
      return;
    }
    try {
      const res = fromApiMessage(
        await apiFetch("/api/auth/forget/otp", {
          method: "POST",
          body: JSON.stringify({ token, ...parsed.data }),
        }, ApiMessageDtoSchema),
      );
      toast.success(res.message ?? "");
      setTimeout(() => router.push("/sign-in"), 1200);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 shadow-lg">
        <h1 className="text-xl font-bold mb-2">{t.title}</h1>
        <p className="text-sm text-slate-500 mb-5">
          {step === 1 ? t.step1Desc : t.step2Desc}
        </p>

        {step === 1 ? (
          <form onSubmit={handleRequestOtp} noValidate className="space-y-4">
            <FormField label={dict.common.email} htmlFor="forget-email" required hint={dict.forms.help.email} error={fieldErrors.email}>
              <input
                id="forget-email"
                type="email"
                required
                value={email}
                onChange={(e) => { setEmail(e.target.value); clearFieldError("email"); }}
                placeholder={t.emailPlaceholder}
                className={fieldInputClass(!!fieldErrors.email)}
              />
            </FormField>
            <FormField label={dict.signIn.roleLabel} htmlFor="forget-jobs" required hint={dict.forms.help.jobs} error={fieldErrors.jobs}>
              <SelectField
                id="forget-jobs"
                hasError={!!fieldErrors.jobs}
                value={jobs}
                onChange={(e) => { setJobs(e.target.value); clearFieldError("jobs"); }}
              >
                <option value="Magang">Magang</option>
                <option value="Karyawan">Karyawan</option>
                <option value="Sub Admin">Sub Admin</option>
                <option value="Admin">Admin</option>
              </SelectField>
            </FormField>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2.5 text-sm font-semibold transition"
            >
              {t.sendOtp}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} noValidate className="space-y-4">
            <FormField label={t.otpLabel} htmlFor="reset-otp" required error={fieldErrors.otp}>
              <input
                id="reset-otp"
                type="text"
                inputMode="numeric"
                required
                value={otp}
                onChange={(e) => { setOtp(e.target.value); clearFieldError("otp"); }}
                placeholder={t.otpPlaceholder}
                className={fieldInputClass(!!fieldErrors.otp)}
              />
            </FormField>
            <FormField label={t.newPasswordLabel} htmlFor="reset-password" required error={fieldErrors.password_baru}>
              <>
                <input
                  id="reset-password"
                  type="password"
                  required
                  aria-invalid={!!fieldErrors.password_baru}
                  aria-describedby={fieldErrors.password_baru ? "reset-password-error" : undefined}
                  value={passwordBaru}
                  onChange={(e) => { setPasswordBaru(e.target.value); clearFieldError("password_baru"); }}
                  placeholder={t.newPasswordPlaceholder}
                  className={fieldInputClass(!!fieldErrors.password_baru)}
                />
                <PasswordChecklist password={passwordBaru} labels={dict.signIn.passwordRules} />
              </>
            </FormField>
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
