export interface AttendanceCaptureResult {
  descriptor: number[] | null;
  photo: File | null;
  geo: { latitude: number; longitude: number; accuracy: number } | null;
  locationName?: string;
  label?: string;
}

export interface CameraOption {
  deviceId: string;
  label: string;
}

export type LivenessStep = "left" | "right" | "center" | "done";

export interface AttendanceCaptureProps {
  title: string;
  submitLabel?: string;
  /** Jika > 0, kirim otomatis setelah verifikasi & posisi wajah di area valid siap. */
  autoSubmitSeconds?: number;
  /** Submit stays disabled until a face is detected inside the scanner area. */
  faceRequired: boolean;
  /** False bila akun belum mendaftarkan wajah (deteksi absensi dinonaktifkan hingga daftar di Profil). */
  faceEnrolled?: boolean;
  /** Aktifkan tantangan tolah-toleh kepala (kiri -> kanan -> lurus) saat model wajah aktif. */
  livenessCheck?: boolean;
  /** Menandai kegagalan verifikasi/submit dari server agar ring merah kedap-kedip + muter aktif. */
  failed?: boolean;
  /** Capture a JPEG still from the video frame (attendance evidence). */
  withPhoto: boolean;
  /** Read GPS coordinates alongside the capture (attendance only). */
  withGeo: boolean;
  /** When set, a consent checkbox is shown and required (face enrollment). */
  consentLabel?: string;
  /** Optional label input when registering multiple face templates. */
  labelField?: { label: string; placeholder: string };
  /** Identitas pengguna untuk QR code & watermark foto (nama, NIP, user ID). */
  userIdentity?: { id: string; name: string; nip?: string };
  labels: {
    camera: string;
    faceDetected: string;
    faceNotDetected: string;
    locating: string;
    geoDenied: string;
    geoAccuracyPrefix: string;
    grantCamera: string;
    loadingModel: string;
    autoCountdown?: string;
    submitting?: string;
    turnLeft?: string;
    turnRight?: string;
    lookCenter?: string;
    livenessPassed?: string;
    enrollReady?: string;
    retryFailed?: string;
    moveIntoArea?: string;
    moveCloser?: string;
    notEnrolled?: string;
  };
  cancelLabel: string;
  closeLabel?: string;
  onClose: () => void;
  onCapture: (result: AttendanceCaptureResult) => void;
}

