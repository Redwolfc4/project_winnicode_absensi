"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import AttendanceCapture from "../../components/attendance/AttendanceCapture";
import ConfirmModal from "../../components/ui/ConfirmModal";
import FormField, { fieldInputClass } from "../../components/ui/FormField";
import FormHelper from "../../components/ui/FormHelper";
import PhotoCropModal from "../../components/profile/PhotoCropModal";
import { getDictionary } from "../../languages";
import { apiFetch, useProfileFacesQuery, useProfileQuery } from "../../lib/api";
import { blockNonDigitKey, digitsOnly } from "../../lib/digits";
import { useLanguage } from "../../lib/useLanguage";
import { toFieldErrors } from "../../lib/validation";
import type { FaceTemplate } from "../../models";
import { ApiMessageDtoSchema, fromApiMessage } from "../../dto/common";
import {
  PROFILE_LIMITS,
  ProfileFormSchema,
  ProfilePhotoSchema,
  toEnrollFaceFormData,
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
  const facesQuery = useProfileFacesQuery();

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
  const [deletingFace, setDeletingFace] = useState<FaceTemplate | null>(null);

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
    mutationFn: async (payload: { descriptor: number[]; photo: File | null; label?: string }) =>
      fromApiMessage(
        await apiFetch("/api/profiles/face", {
          method: "POST",
          body: toEnrollFaceFormData(payload.descriptor, payload.photo, payload.label),
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setShowEnroll(false);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["profile", "faces"] });
    },
  });

  const deleteFaceMutation = useMutation({
    mutationFn: async (faceId: string) =>
      fromApiMessage(
        await apiFetch(`/api/profiles/face/${encodeURIComponent(faceId)}`, {
          method: "DELETE",
        }, ApiMessageDtoSchema),
      ),
    onSuccess: () => {
      setDeletingFace(null);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["profile", "faces"] });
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
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold">{t.faceTitle}</h3>
                {facesQuery.data && (
                  <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-xs font-semibold text-[#fa1fa6] dark:bg-pink-950/50 dark:text-pink-300">
                    {t.faceQuota
                      .replace("{count}", String(facesQuery.data.items.length))
                      .replace("{max}", String(facesQuery.data.maxFaces))}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-slate-500">
                {user?.faceEnrolled || (facesQuery.data?.items.length ?? 0) > 0
                  ? t.faceRegistered
                  : t.faceNotRegistered}
              </p>
            </div>
            {(facesQuery.data?.items.length ?? 0) < (facesQuery.data?.maxFaces ?? 5) && (
              <button
                type="button"
                onClick={() => {
                  enrollMutation.reset();
                  setShowEnroll(true);
                }}
                className="rounded-xl bg-[#ff66c4] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#fa1fa6]"
              >
                {(facesQuery.data?.items.length ?? 0) > 0 ? `+ ${t.addFace}` : t.enrollFace}
              </button>
            )}
          </div>

          <div className="mt-4">
            <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {t.faceListTitle}
            </h4>
            {facesQuery.isLoading ? (
              <p className="text-xs text-slate-500">{dict.table.loading}</p>
            ) : !facesQuery.data || facesQuery.data.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800">
                {t.faceEmpty}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {facesQuery.data.items.map((face) => (
                  <div
                    key={face.id}
                    className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3 transition hover:border-pink-300 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    {face.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={face.photoUrl}
                        alt={face.label}
                        className="h-14 w-14 shrink-0 rounded-xl border border-pink-200 object-cover dark:border-pink-900/50"
                      />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-[#fa1fa6] dark:bg-pink-950/50 dark:text-pink-300">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-6 w-6" aria-hidden="true">
                          <circle cx="12" cy="8" r="4" />
                          <path d="M5 20a7 7 0 0 1 14 0" />
                        </svg>
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">{face.label}</p>
                        <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {t.faceActive}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {new Intl.DateTimeFormat(
                          language === "id" ? "id-ID" : language === "zh" ? "zh-CN" : "en-US",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Asia/Jakarta",
                          },
                        ).format(new Date(face.createdAt))}{" "}
                        WIB
                      </p>
                      <button
                        type="button"
                        onClick={() => setDeletingFace(face)}
                        className="mt-1.5 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                      >
                        {dict.common.delete}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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
          submitLabel={(facesQuery.data?.items.length ?? 0) > 0 ? t.addFace : t.enrollFace}
          faceRequired
          livenessCheck
          failed={enrollMutation.isError}
          withPhoto
          withGeo={false}
          labelField={{ label: t.faceLabel, placeholder: t.faceLabelPlaceholder }}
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
            if (result.descriptor) {
              enrollMutation.mutate({
                descriptor: result.descriptor,
                photo: result.photo,
                label: result.label,
              });
            }
          }}
        />
      )}
      <ConfirmModal
        open={!!deletingFace}
        message={dict.common.confirmDeleteNamed.replace("{name}", deletingFace?.label ?? "")}
        loading={deleteFaceMutation.isPending}
        onClose={() => setDeletingFace(null)}
        onConfirm={() => deletingFace && deleteFaceMutation.mutate(deletingFace.id)}
      />
    </AppShell>
  );
}
