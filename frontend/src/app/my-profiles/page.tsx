"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import { getDictionary } from "../../languages";
import { apiFetch, useProfileQuery } from "../../lib/api";
import { useLanguage } from "../../lib/useLanguage";
import { useAppStore } from "../../store/useAppStore";
import type { MsgResponse } from "../../types/lib/api";

export default function MyProfilesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useAppStore((s) => s.token);
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.profile;
  const { data, isError } = useProfileQuery();

  const [nama, setNama] = useState<string | null>(null);
  const [noHp, setNoHp] = useState<string | null>(null);
  const [alamat, setAlamat] = useState<string | null>(null);
  const [asalSekolah, setAsalSekolah] = useState<string | null>(null);
  const [nik, setNik] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const user = data?.user || null;
  const valNama = nama ?? user?.nama ?? "";
  const valNoHp = noHp ?? user?.no_hp ?? "";
  const valAlamat = alamat ?? user?.alamat ?? "";
  const valAsal = asalSekolah ?? user?.asal_sekolah ?? "";
  const valNik = nik ?? user?.nik ?? "";
  const valPhoto = photo ?? user?.photo_profile ?? "";

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/profiles/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.msg || dict.common.uploadFailed);
      return json as { url: string; msg: string };
    },
    onSuccess: (res) => {
      setPhoto(res.url);
      setMsg(res.msg);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<MsgResponse>("/api/profiles", {
        method: "POST",
        body: JSON.stringify({
          nama: valNama,
          no_hp: valNoHp,
          alamat: valAlamat,
          asal_sekolah: valAsal,
          nik: valNik,
          photo_profile: valPhoto,
        }),
      }),
    onSuccess: (res) => {
      setMsg(res.msg);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadMutation.mutate(file);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <AppShell user={user} title={t.title}>
      <div className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        {msg && (
          <div role="status" className="mb-4 rounded-xl bg-emerald-50 text-emerald-700 px-4 py-2.5 text-sm">
            {msg}
          </div>
        )}
        <div className="flex items-center gap-4 mb-5">
          <img
            src={valPhoto || "https://i.ibb.co.com/5Yd94zx/user.png"}
            alt={valNama}
            className="h-16 w-16 rounded-full object-cover border border-pink-200"
          />
          <label className="inline-block cursor-pointer rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
            {uploadMutation.isPending ? t.uploading : t.changePhoto}
            <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
          </label>
        </div>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="prof-nama" className="block text-xs font-semibold mb-1">{t.name}</label>
            <input
              id="prof-nama"
              value={valNama}
              onChange={(e) => setNama(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-nik" className="block text-xs font-semibold mb-1">{t.nik}</label>
            <input
              id="prof-nik"
              value={valNik}
              onChange={(e) => setNik(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-hp" className="block text-xs font-semibold mb-1">{t.phone}</label>
            <input
              id="prof-hp"
              value={valNoHp}
              onChange={(e) => setNoHp(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-asal" className="block text-xs font-semibold mb-1">{t.school}</label>
            <input
              id="prof-asal"
              value={valAsal}
              onChange={(e) => setAsalSekolah(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-alamat" className="block text-xs font-semibold mb-1">{t.address}</label>
            <textarea
              id="prof-alamat"
              rows={3}
              value={valAlamat}
              onChange={(e) => setAlamat(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="rounded-xl bg-[#ff66c4] hover:bg-[#fa1fa6] text-white px-5 py-2.5 text-sm font-semibold"
          >
            {t.save}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
