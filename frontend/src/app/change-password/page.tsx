"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useMeQuery } from "../../lib/api";
import { toFieldErrors } from "../../lib/validation";
import { useLanguage } from "../../lib/useLanguage";
import FormField, { fieldInputClass } from "../../components/ui/FormField";
import PasswordChecklist from "../../components/ui/PasswordChecklist";
import { toast } from "sonner";
import { ApiMessageDtoSchema, ChangePasswordRequestSchema, fromApiMessage, type ChangePasswordRequestDto } from "../../dto";
import type { FieldErrors } from "../../types/lib/schemas";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { data, isError } = useMeQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.changePassword;
  const [passwordLama, setPasswordLama] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const clearFieldError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const mutation = useMutation({
    mutationFn: async (payload: ChangePasswordRequestDto) =>
      fromApiMessage(
        await apiFetch("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify(payload),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      toast.success(res.message ?? "");
      setFieldErrors({});
      setPasswordLama("");
      setPasswordBaru("");
      setKonfirmasi("");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    const parsed = ChangePasswordRequestSchema.safeParse({
      password_lama: passwordLama,
      password_baru: passwordBaru,
      konfirmasi_password: konfirmasi,
    });
    if (!parsed.success) {
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }
    mutation.mutate(parsed.data);
  };

  return (
    <AppShell user={data || null} title={t.title}>
      <div className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label={t.oldLabel} htmlFor="old-password" required error={fieldErrors.password_lama}>
            <input
              id="old-password"
              type="password"
              required
              aria-invalid={!!fieldErrors.password_lama}
              aria-describedby={fieldErrors.password_lama ? "old-password-helper" : undefined}
              value={passwordLama}
              onChange={(e) => { setPasswordLama(e.target.value); clearFieldError("password_lama"); }}
              placeholder={t.oldPlaceholder}
              className={fieldInputClass(!!fieldErrors.password_lama)}
            />
          </FormField>
          <FormField label={t.newLabel} htmlFor="new-password" required error={fieldErrors.password_baru}>
            <>
              <input
                id="new-password"
                type="password"
                required
                aria-invalid={!!fieldErrors.password_baru}
                aria-describedby={fieldErrors.password_baru ? "new-password-helper" : undefined}
                value={passwordBaru}
                onChange={(e) => { setPasswordBaru(e.target.value); clearFieldError("password_baru"); }}
                placeholder={t.newPlaceholder}
                className={fieldInputClass(!!fieldErrors.password_baru)}
              />
              <PasswordChecklist password={passwordBaru} labels={dict.signIn.passwordRules} />
            </>
          </FormField>
          <FormField label={t.confirmLabel} htmlFor="confirm-password" required error={fieldErrors.konfirmasi_password}>
            <input
              id="confirm-password"
              type="password"
              required
              aria-invalid={!!fieldErrors.konfirmasi_password}
              aria-describedby={fieldErrors.konfirmasi_password ? "confirm-password-helper" : undefined}
              value={konfirmasi}
              onChange={(e) => { setKonfirmasi(e.target.value); clearFieldError("konfirmasi_password"); }}
              placeholder={t.confirmPlaceholder}
              className={fieldInputClass(!!fieldErrors.konfirmasi_password)}
            />
          </FormField>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="w-full rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white py-2.5 text-sm font-semibold"
          >
            {t.submit}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
