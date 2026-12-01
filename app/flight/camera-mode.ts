export const CAMERA_MODES = ["CHASE", "BIRD'S EYE", "ISOMETRIC"] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

/** Parse `?cam=` query parameter into a valid CameraMode, defaulting to CHASE. */
export function parseCameraModeParam(raw: string | null | undefined): CameraMode {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "iso" || normalized === "isometric") return "ISOMETRIC";
  if (normalized === "eye" || normalized === "birds-eye") return "BIRD'S EYE";
  return "CHASE";
}

/** Query-string token written by Share this spot, or null for the default CHASE camera. */
export function cameraModeQueryValue(mode: CameraMode): "iso" | "eye" | null {
  if (mode === "ISOMETRIC") return "iso";
  if (mode === "BIRD'S EYE") return "eye";
  return null;
}
