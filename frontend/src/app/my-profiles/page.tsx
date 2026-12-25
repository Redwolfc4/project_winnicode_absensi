"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AttendanceCapture from "../../components/attendance/AttendanceCapture";
import FormField, { fieldInputClass } from "../../components/ui/FormField";
import FormHelper from "../../components/ui/FormHelper";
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
    onSuccess: () => {
      clearPhoto();
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });

  const enrollMutation = useMutation({
    mutationFn: async (descriptor: number[]) =>
      fromApiMessage(
        await apiFetch("/api/profiles/face", {
          method: "POST",
          body: JSON.stringify({ descriptor, consent: true }),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setShowEnroll(false);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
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
      return;
    }
    setErrors({});
    saveMutation.mutate({ form: parsed.data, photo: photoFile });
  };

  return (
    <AppShell user={user} title={t.title}>
      <div className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center gap-4 mb-5">
          <img
            src={valPhoto || "/avatar-default.png"}
            alt={valNama}
            className="h-16 w-16 rounded-full object-cover border border-pink-200"
          />
          <label className="inline-block cursor-pointer rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
            {t.changePhoto}
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-describedby={errors.photo ? "prof-photo-error" : undefined} onChange={handlePickPhoto} className="hidden" />
          </label>
        </div>
        {errors.photo && (
          <FormHelper id="prof-photo-error" variant="invalid">
            {errors.photo}
          </FormHelper>
        )}
        {user && (
          <dl className="mb-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-slate-500">{dict.common.email}</dt>
              <dd className="font-medium break-all">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{dict.forms.label.jobs}</dt>
              <dd className="font-medium">{user.jobTitle}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{dict.forms.label.department}</dt>
              <dd className="font-medium">{user.department || "-"}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{dict.dashboard.workHours}</dt>
              <dd className="font-medium">
                {[user.workStartTime, user.workEndTime].filter(Boolean).join(" – ") || "-"} WIB
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{dict.forms.label.period}</dt>
              <dd className="font-medium">
                {[user.startDate, user.endDate].filter(Boolean).join(" – ") || "-"}
              </dd>
            </div>
            {user.faceEnrolledAt ? (
              <div>
                <dt className="text-xs text-slate-500">{t.faceTitle}</dt>
                <dd className="font-medium">{user.faceEnrolledAt}</dd>
              </div>
            ) : null}
          </dl>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label={t.name} htmlFor="prof-nama" hint={dict.forms.help.name} error={errors.name}>
            <input
              id="prof-nama"
              maxLength={PROFILE_LIMITS.nameMax}
              autoComplete="name"
              value={valNama}
              onChange={(e) => setNama(e.target.value)}
              className={fieldInputClass(!!errors.name)}
            />
          </FormField>
          <FormField label={t.nik} htmlFor="prof-nik" hint={dict.forms.help.nik} error={errors.nik}>
            <input
              id="prof-nik"
              inputMode="numeric"
              maxLength={PROFILE_LIMITS.nikLength}
              value={valNik}
              onKeyDown={blockNonDigitKey}
              onChange={(e) => setNik(digitsOnly(e.target.value))}
              className={fieldInputClass(!!errors.nik)}
            />
          </FormField>
          <FormField label={t.phone} htmlFor="prof-hp" hint={dict.forms.help.phone} error={errors.phone}>
            <input
              id="prof-hp"
              maxLength={PROFILE_LIMITS.phoneMax}
              type="tel"
              inputMode="numeric"
              value={valNoHp}
              onKeyDown={blockNonDigitKey}
              onChange={(e) => setNoHp(digitsOnly(e.target.value))}
              className={fieldInputClass(!!errors.phone)}
            />
          </FormField>
          <FormField label={t.school} htmlFor="prof-asal" hint={dict.forms.help.school} error={errors.school}>
            <input
              id="prof-asal"
              maxLength={PROFILE_LIMITS.schoolMax}
              value={valAsal}
              onChange={(e) => setAsalSekolah(e.target.value)}
              className={fieldInputClass(!!errors.school)}
            />
          </FormField>
          <FormField label={t.address} htmlFor="prof-alamat" hint={dict.forms.help.address} error={errors.address}>
            <textarea
              id="prof-alamat"
              maxLength={PROFILE_LIMITS.addressMax}
              rows={3}
              value={valAlamat}
              onChange={(e) => setAlamat(e.target.value)}
              className={fieldInputClass(!!errors.address)}
            />
          </FormField>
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
            onClick={() => {
              enrollMutation.reset();
              setShowEnroll(true);
            }}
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
          livenessCheck
          failed={enrollMutation.isError}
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
            turnLeft: dict.attendanceCapture.turnLeft,
            turnRight: dict.attendanceCapture.turnRight,
            lookCenter: dict.attendanceCapture.lookCenter,
            livenessPassed: dict.attendanceCapture.livenessPassed,
            retryFailed: dict.attendanceCapture.retryFailed,
            moveIntoArea: dict.attendanceCapture.moveIntoArea,
            moveCloser: dict.attendanceCapture.moveCloser,
          }}
          cancelLabel={dict.common.cancel}
          closeLabel={dict.common.close}
          onClose={() => setShowEnroll(false)}
          onCapture={(result) => {
            if (result.descriptor) enrollMutation.mutate(result.descriptor);
          }}
        />
      )}
    </AppShell>
  );
}
