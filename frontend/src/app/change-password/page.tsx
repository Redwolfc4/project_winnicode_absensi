"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useMeQuery } from "../../lib/api";
import { ChangePasswordSchema } from "../../lib/schemas";
import { useLanguage } from "../../lib/useLanguage";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { data, isError } = useMeQuery();
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.changePassword;
  const [passwordLama, setPasswordLama] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const mutation = useMutation({
    mutationFn: (payload: {
      password_lama: string;
      password_baru: string;
      konfirmasi_password: string;
    }) =>
      apiFetch<{ msg: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMsg({ type: "ok", text: res.msg });
      setPasswordLama("");
      setPasswordBaru("");
      setKonfirmasi("");
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const parsed = ChangePasswordSchema.safeParse({
      password_lama: passwordLama,
      password_baru: passwordBaru,
      konfirmasi_password: konfirmasi,
    });
    if (!parsed.success) {
      setMsg({ type: "err", text: parsed.error.issues[0]?.message || dict.common.invalidInput });
      return;
    }
    mutation.mutate(parsed.data);
  };

  return (
    <AppShell user={data?.user || null} title={t.title}>
      <div className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        {msg && (
          <div
            role="alert"
            className={`mb-4 rounded-xl px-4 py-2.5 text-sm ${
              msg.type === "ok"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-rose-50 text-rose-700"
            }`}
          >
            {msg.text}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            required
            value={passwordLama}
            onChange={(e) => setPasswordLama(e.target.value)}
            placeholder={t.oldPlaceholder}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
          />
          <input
            type="password"
            required
            value={passwordBaru}
            onChange={(e) => setPasswordBaru(e.target.value)}
            placeholder={t.newPlaceholder}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
          />
          <input
            type="password"
            required
            value={konfirmasi}
            onChange={(e) => setKonfirmasi(e.target.value)}
            placeholder={t.confirmPlaceholder}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
          />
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
