type FaceApiModule = typeof import("@vladmandic/face-api");

const MODEL_BASE = process.env.NEXT_PUBLIC_FACE_MODEL_BASE_URL ?? "/models/face-api";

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

/** Detect the most confident face in a video frame and return its 128-d descriptor. */
export async function detectFaceDescriptor(
  video: HTMLVideoElement,
): Promise<Float32Array | null> {
  if (video.readyState < 2 || video.videoWidth === 0) return null;
  if (!faceapi) await loadFaceModels();
  const result = await faceapi!
    .detectSingleFace(
      video,
      new faceapi!.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }),
    )
    .withFaceLandmarks()
    .withFaceDescriptor();
  return result?.descriptor ?? null;
}
