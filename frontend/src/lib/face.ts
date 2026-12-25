type FaceApiModule = typeof import("@vladmandic/face-api");

const MODEL_BASE = process.env.NEXT_PUBLIC_FACE_MODEL_BASE_URL ?? "/models/face-api";

export type FacePose = "left" | "center" | "right";

export interface FaceTelemetry {
  descriptor: Float32Array;
  yaw: number;
  pose: FacePose;
  /** True bila wajah berada tepat di dalam area lingkaran tengah kamera dengan ukuran ideal. */
  inArea: boolean;
  /** False jika wajah terlalu jauh atau terlalu dekat. */
  tooFar: boolean;
}

let faceapi: FaceApiModule | null = null;
let loading: Promise<void> | null = null;

/**
 * Load the face models once (self-hosted under public/models/face-api).
 * The library is imported dynamically so its TensorFlow.js/telemetry code
 * never evaluates during server-side prerendering of the dashboard page.
 */
export function loadFaceModels(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      faceapi = await import("@vladmandic/face-api");
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_BASE),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE),
      ]);
    })();
  }
  return loading;
}

function classifyPose(yaw: number): FacePose {
  if (yaw <= -0.14) return "left";
  if (yaw >= 0.14) return "right";
  return "center";
}

/** Detect face descriptor, head-turn yaw (mirrored), and whether face sits inside the target oval area. */
export async function detectFaceTelemetry(
  video: HTMLVideoElement,
): Promise<FaceTelemetry | null> {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return null;
  if (!faceapi) await loadFaceModels();
  const result = await faceapi!
    .detectSingleFace(
      video,
      new faceapi!.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }),
    )
    .withFaceLandmarks()
    .withFaceDescriptor();
  if (!result) return null;

  const box = result.detection.box;
  const mirroredCenterX = 1 - (box.x + box.width / 2) / video.videoWidth;
  const centerY = (box.y + box.height / 2) / video.videoHeight;
  const widthRatio = box.width / video.videoWidth;
  const heightRatio = box.height / video.videoHeight;

  const dx = (mirroredCenterX - 0.5) / 0.2;
  const dy = (centerY - 0.5) / 0.26;
  const insideEllipse = dx * dx + dy * dy <= 1;
  const tooFar = widthRatio < 0.14 || heightRatio < 0.22;
  const inArea = insideEllipse && !tooFar && widthRatio <= 0.72;

  const positions = result.landmarks.positions;
  const noseTip = positions[30];
  const leftJaw = positions[0];
  const rightJaw = positions[16];
  let yaw = 0;
  if (noseTip && leftJaw && rightJaw) {
    const minX = Math.min(leftJaw.x, rightJaw.x);
    const maxX = Math.max(leftJaw.x, rightJaw.x);
    const halfSpan = Math.max(1, (maxX - minX) / 2);
    const centerX = (minX + maxX) / 2;
    // Video dipantulkan (-scale-x-100): balik tanda supaya sesuai arah layar.
    yaw = -(noseTip.x - centerX) / halfSpan;
  }

  return {
    descriptor: result.descriptor,
    yaw,
    pose: classifyPose(yaw),
    inArea,
    tooFar,
  };
}

/** Detect the most confident face in a video frame and return its 128-d descriptor. */
export async function detectFaceDescriptor(
  video: HTMLVideoElement,
): Promise<Float32Array | null> {
  const telemetry = await detectFaceTelemetry(video);
  return telemetry?.descriptor ?? null;
}
