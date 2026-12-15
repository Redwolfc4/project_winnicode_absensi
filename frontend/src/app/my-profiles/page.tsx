"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AttendanceCapture from "../../components/attendance/AttendanceCapture";
import { getDictionary } from "../../languages";
import { apiFetch, useProfileQuery } from "../../lib/api";
import { blockNonDigitKey, digitsOnly } from "../../lib/digits";
import { useLanguage } from "../../lib/useLanguage";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  fromUploadPhotoResponse,
  toUpdateProfileRequest,
  UploadPhotoResponseDtoSchema,
} from "../../dto/profile";

export default function MyProfilesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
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
  const [showEnroll, setShowEnroll] = useState(false);

  useEffect(() => {
    if (isError) router.push("/sign-in");
  }, [isError, router]);

  const user = data || null;
  const valNama = nama ?? user?.name ?? "";
  const valNoHp = noHp ?? user?.phone ?? "";
  const valAlamat = alamat ?? user?.address ?? "";
  const valAsal = asalSekolah ?? user?.school ?? "";
  const valNik = nik ?? user?.nik ?? "";
  const valPhoto = photo ?? user?.photoUrl ?? "";

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("image", file);
      const json = await apiFetch("/api/profiles/upload", {
        method: "POST",
        body: formData,
      });
      return fromUploadPhotoResponse(UploadPhotoResponseDtoSchema.parse(json));
    },
    onSuccess: (res) => {
      setPhoto(res.url);
      setMsg(res.message);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const saveMutation = useMutation({
    mutationFn: async () =>
      fromApiMessage(
        await apiFetch("/api/profiles", {
          method: "POST",
          body: JSON.stringify(
            toUpdateProfileRequest({
              name: valNama,
              phone: valNoHp,
              address: valAlamat,
              school: valAsal,
              nik: valNik,
              photoUrl: valPhoto,
            }),
          ),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message ?? null);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const enrollMutation = useMutation({
    mutationFn: async (descriptor: number[]) =>
      fromApiMessage(
        await apiFetch("/api/profiles/face", {
          method: "POST",
          body: JSON.stringify({ descriptor, consent: true }),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message ?? null);
      setShowEnroll(false);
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
            src={valPhoto || "/avatar-default.png"}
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
              type="tel"
              inputMode="numeric"
              value={valNoHp}
              onKeyDown={blockNonDigitKey}
              onChange={(e) => setNoHp(digitsOnly(e.target.value))}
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
        <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
          <h3 className="mb-1 text-sm font-bold">{t.faceTitle}</h3>
          <p className="mb-3 text-sm text-slate-500">
            {user?.faceEnrolled ? t.faceRegistered : t.faceNotRegistered}
          </p>
          <button
            type="button"
            onClick={() => setShowEnroll(true)}
            className="rounded-xl bg-[#ff66c4] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#fa1fa6]"
          >
            {user?.faceEnrolled ? t.reenrollFace : t.enrollFace}
          </button>
        </div>
      </div>
      {showEnroll && (
        <AttendanceCapture
          title={t.faceTitle}
          submitLabel={user?.faceEnrolled ? t.reenrollFace : t.enrollFace}
          faceRequired
          withPhoto={false}
          withGeo={false}
          consentLabel={dict.attendanceCapture.consent}
          labels={{
            camera: dict.attendanceCapture.camera,
            faceDetected: dict.attendanceCapture.faceDetected,
            faceNotDetected: dict.attendanceCapture.faceNotDetected,
            locating: dict.attendanceCapture.locating,
            geoDenied: dict.attendanceCapture.geoDenied,
            geoAccuracyPrefix: dict.attendanceCapture.geoAccuracyPrefix,
            grantCamera: dict.attendanceCapture.grantCamera,
            loadingModel: dict.attendanceCapture.loadingModel,
          }}
          cancelLabel={dict.common.cancel}
          onClose={() => setShowEnroll(false)}
          onCapture={(result) => {
            if (result.descriptor) enrollMutation.mutate(result.descriptor);
          }}
        />
      )}
    </AppShell>
  );
}
