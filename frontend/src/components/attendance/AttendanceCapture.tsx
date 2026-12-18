"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { detectFaceDescriptor, loadFaceModels } from "../../lib/face";
import FormField from "../ui/FormField";

export interface AttendanceCaptureResult {
  descriptor: number[] | null;
  photo: File | null;
  geo: { latitude: number; longitude: number; accuracy: number } | null;
  note?: string;
}

interface CameraOption {
  deviceId: string;
  label: string;
}

interface AttendanceCaptureProps {
  title: string;
  submitLabel: string;
  /** Submit stays disabled until a face is detected when true. */
  faceRequired: boolean;
  /** Capture a JPEG still from the video frame (attendance evidence). */
  withPhoto: boolean;
  /** Read GPS coordinates alongside the capture (attendance only). */
  withGeo: boolean;
  /** When set, a consent checkbox is shown and required (face enrollment). */
  consentLabel?: string;
  /** When set, a free-text note field is shown (check-out note). */
  noteLabel?: string;
  notePlaceholder?: string;
  labels: {
    camera: string;
    faceDetected: string;
    faceNotDetected: string;
    locating: string;
    geoDenied: string;
    geoAccuracyPrefix: string;
    grantCamera: string;
    loadingModel: string;
  };
  cancelLabel: string;
  onClose: () => void;
  onCapture: (result: AttendanceCaptureResult) => void;
}

const LAST_CAMERA_KEY = "absensiku-camera";

export default function AttendanceCapture({
  title,
  submitLabel,
  faceRequired,
  withPhoto,
  withGeo,
  consentLabel,
  noteLabel,
  notePlaceholder,
  labels,
  cancelLabel,
  onClose,
  onCapture,
}: AttendanceCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const descriptorRef = useRef<Float32Array | null>(null);
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [faceDetected, setFaceDetected] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [geo, setGeo] = useState<AttendanceCaptureResult["geo"]>(null);
  const [geoError, setGeoError] = useState<boolean>(
    () => typeof navigator !== "undefined" && !navigator.geolocation,
  );
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const refreshCameras = useCallback(async (): Promise<CameraOption[]> => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videos = devices
        .filter((device) => device.kind === "videoinput")
        .map((device, i) => ({
          deviceId: device.deviceId,
          label: device.label || `${labels.camera} ${i + 1}`,
        }));
      setCameras(videos);
      return videos;
    } catch {
      return [];
    }
  }, [labels.camera]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        await loadFaceModels();
        if (!cancelled) setModelReady(true);
      } catch {
        // Model gagal dimuat: deteksi wajah nonaktif, capture foto tetap bisa.
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "user" } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const list = await refreshCameras();
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(LAST_CAMERA_KEY);
        } catch {
          saved = null;
        }
        const pick =
          saved && list.some((camera) => camera.deviceId === saved)
            ? saved
            : list[0]?.deviceId;
        if (pick) setSelectedId(pick);
        const currentId = stream.getVideoTracks()[0]?.getSettings().deviceId;
        if (pick && pick !== currentId) {
          stream.getTracks().forEach((track) => track.stop());
          const switched = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { deviceId: { exact: pick } },
          });
          if (cancelled) {
            switched.getTracks().forEach((track) => track.stop());
            return;
          }
          streamRef.current = switched;
          if (videoRef.current) {
            videoRef.current.srcObject = switched;
            await videoRef.current.play().catch(() => undefined);
          }
        }
      } catch {
        if (!cancelled) setCameraError(true);
      }
    })();

    const onDeviceChange = () => {
      void refreshCameras();
    };
    navigator.mediaDevices?.addEventListener("devicechange", onDeviceChange);
    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener("devicechange", onDeviceChange);
      stopStream();
    };
  }, [refreshCameras, stopStream]);

  useEffect(() => {
    if (!modelReady) return;
    const timer = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video) return;
      const descriptor = await detectFaceDescriptor(video).catch(() => null);
      descriptorRef.current = descriptor;
      setFaceDetected(!!descriptor);
    }, 350);
    return () => window.clearInterval(timer);
  }, [modelReady]);

  useEffect(() => {
    if (!withGeo || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setGeo({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      () => setGeoError(true),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [withGeo]);

  const switchCamera = async (deviceId: string) => {
    setSelectedId(deviceId);
    try {
      localStorage.setItem(LAST_CAMERA_KEY, deviceId);
    } catch {
      // Abaikan: penyimpanan preferensi bersifat best-effort.
    }
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { deviceId: { exact: deviceId } },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setCameraError(false);
    } catch {
      setCameraError(true);
    }
  };

  const capturePhoto = async (): Promise<File | null> => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return null;
    const scale = Math.min(1, 1280 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) =>
      canvas.toBlob(
        (blob) =>
          resolve(blob ? new File([blob], `absen-${Date.now()}.jpg`, { type: "image/jpeg" }) : null),
        "image/jpeg",
        0.85,
      ),
    );
  };

  const handleSubmit = async () => {
    setBusy(true);
    try {
      const photo = withPhoto ? await capturePhoto() : null;
      onCapture({
        descriptor: descriptorRef.current ? Array.from(descriptorRef.current) : null,
        photo,
        geo,
        note: note.trim() || undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const submitDisabled =
    busy || cameraError || (faceRequired && !faceDetected) || (!!consentLabel && !consent);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900">
        <h2 className="mb-4 text-lg font-bold">{title}</h2>

        <FormField label={labels.camera} htmlFor="attendance-camera">
          <select
          id="attendance-camera"
          value={selectedId}
          onChange={(e) => void switchCamera(e.target.value)}
          disabled={cameras.length < 2}
          className="mb-4 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          {cameras.length === 0 && <option value="">—</option>}
          {cameras.map((camera) => (
            <option key={camera.deviceId} value={camera.deviceId}>
              {camera.label}
            </option>
          ))}
          </select>
        </FormField>

        {cameraError ? (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:bg-rose-950/40">
            {labels.grantCamera}
          </p>
        ) : (
          <div className="relative">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="aspect-video w-full -scale-x-100 rounded-2xl bg-black object-cover"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`h-56 w-44 rounded-[50%] border-4 transition-colors ${
                  faceDetected ? "border-emerald-400" : "border-white/70"
                }`}
              />
            </div>
          </div>
        )}

        <p
          aria-live="polite"
          className={`mt-3 text-sm font-medium ${
            faceDetected ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
          }`}
        >
          {faceDetected ? labels.faceDetected : labels.faceNotDetected}
        </p>
        {!modelReady && <p className="mt-1 text-xs text-slate-500">{labels.loadingModel}</p>}
        {withGeo && (
          <p className="mt-1 text-xs text-slate-500">
            {geo
              ? `${labels.geoAccuracyPrefix}${Math.round(geo.accuracy)} m`
              : geoError
                ? labels.geoDenied
                : labels.locating}
          </p>
        )}

        {noteLabel && (
          <div className="mt-4">
            <FormField label={noteLabel} htmlFor="attendance-note">
              <textarea
              id="attendance-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={notePlaceholder}
              maxLength={200}
              rows={2}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
            </FormField>
          </div>
        )}

        {consentLabel && (
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#ff66c4]"
            />
            {consentLabel}
          </label>
        )}

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={submitDisabled}
            onClick={() => void handleSubmit()}
            className="flex-1 rounded-xl bg-[#ff66c4] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#fa1fa6] disabled:opacity-40"
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
