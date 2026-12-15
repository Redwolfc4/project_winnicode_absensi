"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AttendanceCapture from "../../components/attendance/AttendanceCapture";
import PhotoCropModal from "../../components/profile/PhotoCropModal";
import { getDictionary } from "../../languages";
import { apiFetch, useProfileQuery } from "../../lib/api";
import { blockNonDigitKey, digitsOnly } from "../../lib/digits";
import { useLanguage } from "../../lib/useLanguage";
import { toFieldErrors } from "../../lib/validation";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  PROFILE_LIMITS,
  ProfileFormSchema,
  ProfilePhotoSchema,
  toUpdateProfileFormData,
} from "../../dto/profile";
import type { FieldErrors } from "../../types/lib/schemas";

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
  // Foto baru hanya dipratinjau di browser; baru dikirim ke server bersama "Simpan Perubahan".
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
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
  const valPhoto = photoPreview ?? user?.photoUrl ?? "";

  // Lepas object URL pratinjau saat diganti atau saat meninggalkan halaman (foto yang tak disimpan hilang).
  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: { form: ReturnType<typeof ProfileFormSchema.parse>; photo: File | null }) =>
      fromApiMessage(
        await apiFetch("/api/profiles", {
          method: "POST",
          body: toUpdateProfileFormData(payload.form, payload.photo),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: (res) => {
      setMsg(res.message ?? null);
      clearPhoto();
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

  const handlePickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) setCropFile(file);
  };

  const handleCropApplied = (cropped: File) => {
    const check = ProfilePhotoSchema.safeParse(cropped);
    setCropFile(null);
    if (!check.success) {
      setErrors((prev) => ({ ...prev, photo: check.error.issues[0].message }));
      return;
    }
    setErrors((prev) => {
      const { photo: _photo, ...rest } = prev;
      void _photo;
      return rest;
    });
    setPhotoFile(cropped);
    setPhotoPreview(URL.createObjectURL(cropped));
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const parsed = ProfileFormSchema.safeParse({
      name: valNama,
      nik: valNik,
      phone: valNoHp,
      school: valAsal,
      address: valAlamat,
    });
    if (!parsed.success) {
      setErrors(toFieldErrors(parsed.error));
      setMsg(null);
      return;
    }
    setErrors({});
    saveMutation.mutate({ form: parsed.data, photo: photoFile });
  };

  const fieldProps = (key: string, id: string) => ({
    id,
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${id}-error` : undefined,
  });
  const fieldError = (key: string, id: string) =>
    errors[key] ? (
      <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-rose-600">
        {errors[key]}
      </p>
    ) : null;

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
            {t.changePhoto}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePickPhoto} className="hidden" />
          </label>
        </div>
        {fieldError("photo", "prof-photo")}
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="prof-nama" className="block text-xs font-semibold mb-1">{t.name}</label>
            <input
              {...fieldProps("name", "prof-nama")}
              maxLength={PROFILE_LIMITS.nameMax}
              autoComplete="name"
              value={valNama}
              onChange={(e) => setNama(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            {fieldError("name", "prof-nama")}
          </div>
          <div>
            <label htmlFor="prof-nik" className="block text-xs font-semibold mb-1">{t.nik}</label>
            <input
              {...fieldProps("nik", "prof-nik")}
              inputMode="numeric"
              maxLength={PROFILE_LIMITS.nikLength}
              value={valNik}
              onKeyDown={blockNonDigitKey}
              onChange={(e) => setNik(digitsOnly(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            {fieldError("nik", "prof-nik")}
          </div>
          <div>
            <label htmlFor="prof-hp" className="block text-xs font-semibold mb-1">{t.phone}</label>
            <input
              {...fieldProps("phone", "prof-hp")}
              maxLength={PROFILE_LIMITS.phoneMax}
              type="tel"
              inputMode="numeric"
              value={valNoHp}
              onKeyDown={blockNonDigitKey}
              onChange={(e) => setNoHp(digitsOnly(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            {fieldError("phone", "prof-hp")}
          </div>
          <div>
            <label htmlFor="prof-asal" className="block text-xs font-semibold mb-1">{t.school}</label>
            <input
              {...fieldProps("school", "prof-asal")}
              maxLength={PROFILE_LIMITS.schoolMax}
              value={valAsal}
              onChange={(e) => setAsalSekolah(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            {fieldError("school", "prof-asal")}
          </div>
          <div>
            <label htmlFor="prof-alamat" className="block text-xs font-semibold mb-1">{t.address}</label>
            <textarea
              {...fieldProps("address", "prof-alamat")}
              maxLength={PROFILE_LIMITS.addressMax}
              rows={3}
              value={valAlamat}
              onChange={(e) => setAlamat(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            {fieldError("address", "prof-alamat")}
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
      {cropFile && (
        <PhotoCropModal
          file={cropFile}
          title={t.cropTitle}
          hint={t.cropHint}
          zoomLabel={t.cropZoom}
          cancelLabel={dict.common.cancel}
          applyLabel={t.cropApply}
          onClose={() => setCropFile(null)}
          onApply={handleCropApplied}
        />
      )}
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
