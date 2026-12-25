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

