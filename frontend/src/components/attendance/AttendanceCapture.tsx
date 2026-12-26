"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { detectFaceTelemetry, loadFaceModels } from "../../lib/face";
import { speakInstruction, stopSpeaking } from "../../lib/speech";
import { useLanguage } from "../../lib/useLanguage";
import { matchUserQrPayload, resolveLocationName, stampAttendanceWatermark } from "../../lib/watermark";
import FormField, { fieldInputClass } from "../ui/FormField";
import SelectField from "../ui/SelectField";
import type {
  AttendanceCaptureProps,
  AttendanceCaptureResult,
  CameraOption,
  LivenessStep,
} from "../../types/components/attendance/AttendanceCapture";

export type { AttendanceCaptureResult } from "../../types/components/attendance/AttendanceCapture";

const LAST_CAMERA_KEY = "absensiku-camera";
const OUT_OF_AREA_RESET_TICKS = 4;

function CloseGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

/**
 * Modal kamera biometric ala Gojek dengan masker spotlight gelap, area oval terpusat,
 * cincin scanner berputar & berkedip (merah saat di luar area/salah, hijau saat terverifikasi),
 * validasi tolah-toleh (liveness), dan pembatalan otomatis bila wajah keluar area.
 */
export default function AttendanceCapture({
  title,
  submitLabel,
  autoSubmitSeconds = 0,
  faceRequired,
  faceEnrolled = true,
  livenessCheck = false,
  failed = false,
  withPhoto,
  withGeo,
  consentLabel,
  labelField,
  userIdentity,
  labels,
  cancelLabel,
  closeLabel,
  onClose,
  onCapture,
}: AttendanceCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const descriptorRef = useRef<Float32Array | null>(null);
  const submittedRef = useRef(false);
  const failureAckRef = useRef(false);
  const livenessStepRef = useRef<LivenessStep>(livenessCheck ? "left" : "done");
  const missedAreaTicksRef = useRef(0);

  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [faceInArea, setFaceInArea] = useState(false);
  const [faceTooFar, setFaceTooFar] = useState(false);
  const [livenessStep, setLivenessStep] = useState<LivenessStep>(livenessCheck ? "left" : "done");
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [geo, setGeo] = useState<AttendanceCaptureResult["geo"]>(null);
  const [locationName, setLocationName] = useState("");
  const [scanMode, setScanMode] = useState<"face" | "qr">("face");
  const [qrVerified, setQrVerified] = useState(false);
  const [qrMismatch, setQrMismatch] = useState(false);
  const [geoError, setGeoError] = useState<boolean>(
    () => typeof navigator !== "undefined" && !navigator.geolocation,
  );
  const [geoGraceDone, setGeoGraceDone] = useState(!withGeo);
  const [consent, setConsent] = useState(false);
  const [faceLabel, setFaceLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        await loadFaceModels();
        if (!cancelled) setModelReady(true);
      } catch {
        if (!cancelled) setModelFailed(true);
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
        if (!cancelled) setCameraReady(true);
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
    if (!modelReady || !faceEnrolled) return;
    const timer = window.setInterval(async () => {
      if (failed && !failureAckRef.current) {
        failureAckRef.current = true;
        submittedRef.current = false;
        if (livenessCheck) {
          livenessStepRef.current = "left";
          setLivenessStep("left");
        }
      } else if (!failed) {
        failureAckRef.current = false;
      }

      const video = videoRef.current;
      if (!video) return;
      const telemetry = await detectFaceTelemetry(video).catch(() => null);
      descriptorRef.current = telemetry?.descriptor ?? null;

      if (!telemetry || !telemetry.inArea) {
        setFaceDetected(!!telemetry);
        setFaceInArea(false);
        setFaceTooFar(Boolean(telemetry?.tooFar));
        missedAreaTicksRef.current += 1;
        // Jika wajah keluar dari area kamera cukup lama, batalkan/ulang tahap liveness.
        if (livenessCheck && missedAreaTicksRef.current >= OUT_OF_AREA_RESET_TICKS) {
          livenessStepRef.current = "left";
          setLivenessStep("left");
        }
        return;
      }

      missedAreaTicksRef.current = 0;
      setFaceDetected(true);
      setFaceInArea(true);
      setFaceTooFar(false);

      if (!livenessCheck) return;
      const step = livenessStepRef.current;
      if (step === "left" && telemetry.pose === "left") {
        livenessStepRef.current = "right";
        setLivenessStep("right");
      } else if (step === "right" && telemetry.pose === "right") {
        livenessStepRef.current = "center";
        setLivenessStep("center");
      } else if (step === "center" && telemetry.pose === "center") {
        livenessStepRef.current = "done";
        setLivenessStep("done");
      }
    }, 320);
    return () => window.clearInterval(timer);
  }, [modelReady, faceEnrolled, livenessCheck, failed]);

  useEffect(() => {
    if (!withGeo || !navigator.geolocation) return;
    const graceTimer = window.setTimeout(() => setGeoGraceDone(true), 2500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextGeo = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setGeo(nextGeo);
        setGeoGraceDone(true);
        void resolveLocationName(nextGeo.latitude, nextGeo.longitude).then(setLocationName);
      },
      () => {
        setGeoError(true);
        setGeoGraceDone(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
    return () => window.clearTimeout(graceTimer);
  }, [withGeo]);

  const switchCamera = async (deviceId: string) => {
    setSelectedId(deviceId);
    setCameraReady(false);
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
      setCameraReady(true);
    } catch {
      setCameraError(true);
    }
  };

  useEffect(() => {
    if (scanMode !== "qr" || !cameraReady || !userIdentity || qrVerified) return;
    const offscreen = document.createElement("canvas");
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.videoWidth === 0) return;
      const w = Math.min(640, video.videoWidth);
      const h = Math.round((video.videoHeight / video.videoWidth) * w);
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const code = jsQR(img.data, w, h);
      if (code?.data) {
        if (matchUserQrPayload(code.data, userIdentity.id, userIdentity.nip)) {
          setQrMismatch(false);
          setQrVerified(true);
        } else {
          setQrMismatch(true);
        }
      }
    }, 350);
    return () => window.clearInterval(timer);
  }, [scanMode, cameraReady, userIdentity, qrVerified]);

  const capturePhoto = useCallback(async (): Promise<File | null> => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return null;
    const scale = Math.min(1, 1280 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    if (userIdentity) {
      await stampAttendanceWatermark(canvas, {
        userId: userIdentity.id,
        userName: userIdentity.name,
        nip: userIdentity.nip,
        latitude: geo?.latitude,
        longitude: geo?.longitude,
        accuracyM: geo?.accuracy,
        locationName,
      });
    }
    return new Promise((resolve) =>
      canvas.toBlob(
        (blob) =>
          resolve(blob ? new File([blob], `absen-${Date.now()}.jpg`, { type: "image/jpeg" }) : null),
        "image/jpeg",
        0.85,
      ),
    );
  }, [userIdentity, geo, locationName]);

  const handleSubmit = useCallback(async () => {
    const canProceed = scanMode === "qr" ? qrVerified : faceInArea;
    if (submittedRef.current || !canProceed) return;
    submittedRef.current = true;
    setBusy(true);
    try {
      const photo = withPhoto ? await capturePhoto() : null;
      onCapture({
        descriptor: descriptorRef.current ? Array.from(descriptorRef.current) : null,
        photo,
        geo,
        locationName: locationName || undefined,
        label: faceLabel.trim() || undefined,
      });
    } finally {
      setBusy(false);
    }
  }, [scanMode, qrVerified, faceInArea, withPhoto, capturePhoto, onCapture, geo, locationName, faceLabel]);

  const livenessSatisfied = scanMode === "qr" ? qrVerified : !livenessCheck || modelFailed || livenessStep === "done";
  const areaReady = scanMode === "qr" ? qrVerified : faceEnrolled && (modelFailed ? !faceRequired : faceDetected && faceInArea);
  const isAutoMode = autoSubmitSeconds > 0 && !consentLabel;
  const readyForAuto =
    isAutoMode &&
    cameraReady &&
    !cameraError &&
    !busy &&
    areaReady &&
    livenessSatisfied &&
    (!withGeo || geo !== null || geoError || geoGraceDone);

  useEffect(() => {
    if (!readyForAuto) return;

    let remaining = autoSubmitSeconds;
    const tick = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(tick);
        setSecondsLeft(0);
        void handleSubmit();
      } else {
        setSecondsLeft(remaining);
      }
    }, 1000);

    return () => {
      window.clearInterval(tick);
      setSecondsLeft(null);
    };
  }, [readyForAuto, autoSubmitSeconds, handleSubmit]);

  const displayedCountdown = readyForAuto ? (secondsLeft ?? autoSubmitSeconds) : null;
  const submitDisabled =
    busy ||
    cameraError ||
    !areaReady ||
    !livenessSatisfied ||
    (!!consentLabel && !consent);

  const ringState: "error" | "scanning" | "success" =
    cameraError || failed || (scanMode === "qr" ? qrMismatch : !areaReady)
      ? "error"
      : livenessSatisfied
        ? "success"
        : "scanning";

  const strokeColor =
    ringState === "success" ? "#10b981" : ringState === "scanning" ? "#ff66c4" : "#f43f5e";

  const scanProgress =
    ringState === "error"
      ? 0
      : scanMode === "qr"
        ? qrVerified
          ? 100
          : 50
        : !livenessCheck || modelFailed
          ? 100
          : livenessStep === "left"
            ? 25
            : livenessStep === "right"
              ? 55
              : livenessStep === "center"
                ? 80
                : 100;

  const livenessPrompt =
    livenessStep === "left"
      ? labels.turnLeft ?? "Toleh ke kiri ←"
      : livenessStep === "right"
        ? labels.turnRight ?? "Toleh ke kanan →"
        : livenessStep === "center"
          ? labels.lookCenter ?? "Hadap lurus ke kamera"
          : labels.livenessPassed ?? labels.faceDetected;

  const guideKey =
    scanMode === "qr"
      ? qrVerified
        ? "livenessPassed"
        : "moveIntoArea"
      : !faceEnrolled
        ? "notEnrolled"
        : failed
          ? "retryFailed"
          : !faceDetected
            ? "faceNotDetected"
            : !faceInArea
              ? faceTooFar
                ? "moveCloser"
                : "moveIntoArea"
              : livenessCheck && !livenessSatisfied
                ? livenessStep === "left"
                  ? "turnLeft"
                  : livenessStep === "right"
                    ? "turnRight"
                    : "lookCenter"
                : withGeo
                  ? "livenessPassed"
                  : "enrollReady";

  const guideMessage =
    scanMode === "qr"
      ? qrVerified
        ? withGeo
          ? labels.livenessPassed ?? "QR terverifikasi"
          : labels.enrollReady ?? "QR terverifikasi"
        : qrMismatch
          ? "QR tidak sesuai dengan NIP / akun Anda"
          : "Arahkan QR Code NIP Anda ke kamera"
      : !faceEnrolled
    ? labels.notEnrolled ?? labels.faceNotDetected
    : failed
      ? labels.retryFailed ?? labels.faceNotDetected
      : !faceDetected
        ? labels.faceNotDetected
        : !faceInArea
          ? faceTooFar
            ? labels.moveCloser ?? labels.moveIntoArea ?? labels.faceNotDetected
            : labels.moveIntoArea ?? labels.faceNotDetected
          : livenessCheck && !livenessSatisfied
            ? livenessPrompt
            : withGeo
              ? labels.livenessPassed ?? labels.faceDetected
              : labels.enrollReady ?? labels.livenessPassed ?? labels.faceDetected;

  const language = useLanguage();
  const lastSpokenRef = useRef("");

  useEffect(() => {
    if (!modelReady) return;
    if (guideMessage === lastSpokenRef.current) return;
    lastSpokenRef.current = guideMessage;
    speakInstruction(guideMessage, language, guideKey);
  }, [guideKey, guideMessage, language, modelReady]);

  useEffect(() => () => stopSpeaking(), []);

  const steps = [
    {
      id: "left" as const,
      label: labels.turnLeft ?? "Kiri",
      done: livenessStep === "right" || livenessStep === "center" || livenessStep === "done",
    },
    {
      id: "right" as const,
      label: labels.turnRight ?? "Kanan",
      done: livenessStep === "center" || livenessStep === "done",
    },
    {
      id: "center" as const,
      label: labels.lookCenter ?? "Lurus",
      done: livenessStep === "done",
    },
  ] as const;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[94vh] w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#ff66c4] to-[#fa1fa6] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-white/90" aria-hidden="true" />
            <h2 className="text-base font-bold">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel ?? cancelLabel}
            className="rounded-lg p-1.5 transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
          >
            <CloseGlyph />
          </button>
        </div>

        <div className="max-h-[calc(94vh-3.75rem)] overflow-y-auto p-5">
          {withPhoto && userIdentity && (
            <div className="mb-3 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setScanMode("face");
                  setQrVerified(false);
                  setQrMismatch(false);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  scanMode === "face"
                    ? "bg-white text-[#fa1fa6] shadow-xs dark:bg-slate-900 dark:text-pink-300"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                Verifikasi Wajah
              </button>
              <button
                type="button"
                onClick={() => {
                  setScanMode("qr");
                  setQrVerified(false);
                  setQrMismatch(false);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  scanMode === "qr"
                    ? "bg-white text-[#fa1fa6] shadow-xs dark:bg-slate-900 dark:text-pink-300"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                Scan QR NIP
              </button>
            </div>
          )}

          {cameras.length > 1 && (
            <FormField label={labels.camera} htmlFor="attendance-camera">
              <SelectField
                id="attendance-camera"
                value={selectedId}
                onChange={(e) => void switchCamera(e.target.value)}
                wrapperClassName="mb-3"
              >
                {cameras.map((camera) => (
                  <option key={camera.deviceId} value={camera.deviceId}>
                    {camera.label}
                  </option>
                ))}
              </SelectField>
            </FormField>
          )}

          {cameraError ? (
            <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-6 text-center text-sm font-medium text-rose-600 dark:bg-rose-950/40">
              {labels.grantCamera}
            </p>
          ) : (
            /* Frame biometric bergaya Gojek: area spotlight di tengah, sekeliling gelap */
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-slate-950 shadow-inner">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${scanMode === "qr" ? "" : "-scale-x-100"}`}
              />

              {/* Overlay scanner: Oval wajah ATAU kotak Scan QR */}
              {scanMode === "qr" ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className={`h-48 w-48 rounded-3xl border-4 transition-colors shadow-[0_0_0_9999px_rgba(2,6,23,0.68)] ${
                      qrVerified
                        ? "border-emerald-400"
                        : qrMismatch
                          ? "border-rose-500 animate-face-blink"
                          : "border-[#ff66c4]"
                    }`}
                  />
                </div>
              ) : (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className="relative flex h-56 w-44 items-center justify-center overflow-hidden rounded-[50%] shadow-[0_0_0_9999px_rgba(2,6,23,0.68)]"
                  >
                    {/* Garis pemindai naik turun saat wajah belum terverifikasi penuh */}
                    {ringState !== "success" && (
                      <div
                        className="animate-face-beam h-0.5 w-full opacity-85"
                        style={{
                          background: `linear-gradient(90deg, transparent, ${strokeColor}, transparent)`,
                        }}
                      />
                    )}
                  </div>

                  {/* SVG Oval Scanner tetap tegak di tempat dengan garis progress 0% -> 100% mengelilingi oval */}
                  <svg
                    viewBox="0 0 180 228"
                    className={`pointer-events-none absolute h-56 w-44 ${ringState === "error" ? "animate-face-blink" : ""}`}
                    aria-hidden="true"
                  >
                    {/* Lintasan dasar oval */}
                    <ellipse
                      cx="90"
                      cy="114"
                      rx="87"
                      ry="111"
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth="2.5"
                      strokeOpacity="0.28"
                    />
                    {/* Progress busur mengelilingi oval dari titik atas (0% -> 100%) */}
                    <path
                      d="M 90 3 A 87 111 0 1 1 89.99 3 Z"
                      pathLength={100}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray="100"
                      strokeDashoffset={100 - scanProgress}
                      style={{ transition: "stroke-dashoffset 400ms ease-out, stroke 250ms ease" }}
                    />
                  </svg>
                </div>
              )}

              {modelReady && (
                <div className="pointer-events-none absolute top-3 right-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow backdrop-blur-sm transition-colors ${
                      ringState === "success"
                        ? "bg-emerald-600/90"
                        : ringState === "scanning"
                          ? "bg-pink-600/90"
                          : "bg-rose-600/90"
                    }`}
                  >
                    {scanProgress}%
                  </span>
                </div>
              )}

              {/* Pill instruksi mengambang di bagian bawah viewfinder */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
                <span
                  aria-live="polite"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-colors ${
                    ringState === "success"
                      ? "bg-emerald-600/90"
                      : ringState === "scanning"
                        ? "bg-pink-600/90"
                        : "bg-rose-600/90"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      ringState === "success" ? "bg-white" : "animate-ping bg-white"
                    }`}
                  />
                  {guideMessage}
                </span>
              </div>
            </div>
          )}

          {/* Indikator progress 3 tahap tolah-toleh bergaya stepper modern */}
          {scanMode === "face" && livenessCheck && modelReady && (
            <div className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
              {steps.map((step, idx) => {
                const isActive = areaReady && livenessStep === step.id;
                return (
                  <div key={step.id} className="flex flex-1 items-center gap-1.5">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold transition ${
                        step.done
                          ? "bg-emerald-500 text-white"
                          : isActive
                            ? "bg-[#ff66c4] text-white ring-2 ring-pink-200 dark:ring-pink-900"
                            : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {step.done ? "✓" : idx + 1}
                    </span>
                    <span
                      className={`truncate text-[11px] font-medium ${
                        step.done
                          ? "text-emerald-700 dark:text-emerald-300"
                          : isActive
                            ? "font-semibold text-[#fa1fa6] dark:text-pink-300"
                            : "text-slate-500"
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Info lokasi & model */}
          <div className="mt-2.5 flex flex-col gap-1 text-xs text-slate-500">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {withGeo && (
                <span>
                  {geo
                    ? `${locationName ? `${locationName} · ` : ""}${labels.geoAccuracyPrefix}${Math.round(geo.accuracy)} m`
                    : geoError
                      ? labels.geoDenied
                      : labels.locating}
                </span>
              )}
              {!modelReady && !modelFailed && <span>{labels.loadingModel}</span>}
            </div>
            {geo && (
              <span className="font-mono text-[11px] text-slate-400">
                GPS: {geo.latitude.toFixed(6)}, {geo.longitude.toFixed(6)}
                {userIdentity?.nip ? ` · NIP: ${userIdentity.nip}` : ""}
              </span>
            )}
          </div>

          {isAutoMode && (busy || displayedCountdown !== null) && (
            <div
              aria-live="polite"
              className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <span className="h-2 w-2 animate-ping rounded-full bg-emerald-500" aria-hidden="true" />
              <span>
                {busy || displayedCountdown === 0
                  ? labels.submitting ?? "Mengirim…"
                  : (labels.autoCountdown ?? "{seconds}s").replace("{seconds}", String(displayedCountdown))}
              </span>
            </div>
          )}

          {labelField && (
            <div className="mt-3.5">
              <FormField label={labelField.label} htmlFor="attendance-face-label">
                <input
                  id="attendance-face-label"
                  type="text"
                  maxLength={60}
                  value={faceLabel}
                  onChange={(e) => setFaceLabel(e.target.value)}
                  placeholder={labelField.placeholder}
                  className={fieldInputClass(false)}
                />
              </FormField>
            </div>
          )}

          {consentLabel && (
            <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#ff66c4]"
              />
              {consentLabel}
            </label>
          )}

          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {cancelLabel}
            </button>
            {!isAutoMode && submitLabel && (
              <button
                type="button"
                disabled={submitDisabled}
                onClick={() => void handleSubmit()}
                className="flex-1 rounded-xl bg-[#ff66c4] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#fa1fa6] disabled:opacity-40"
              >
                {submitLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
