import * as THREE from "three";
import { type BirdId, readBird } from "../flight/birds";
import { type CameraMode, parseCameraModeParam } from "../flight/camera-mode";
import { SKY_PRESETS, solarPosition } from "../atmosphere/sky";
import { clamp } from "../lib/math";

// Both of these read browser-only state that must not differ between the server
// render and hydration. useSyncExternalStore serves the server snapshot first and
// then swaps in the real value, which avoids both a mismatch and a cascading
// setState-inside-an-effect.
const COARSE_POINTER_QUERY = "(pointer: coarse), (hover: none)";

export function subscribeToPointerKind(onChange: () => void) {
  const query = window.matchMedia(COARSE_POINTER_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function readTouchPreference() {
  // `?touch=1` forces the on-screen controls on (useful on hybrid laptops and for
  // testing); `?touch=0` forces them off.
  const override = new URLSearchParams(window.location.search).get("touch");
  if (override === "1") return true;
  if (override === "0") return false;
  return window.matchMedia(COARSE_POINTER_QUERY).matches;
}

export function noopSubscribe() {
  return () => {};
}

export const SOUND_VOLUME_KEY = "bev-sound-volume";
export function readSavedSoundVolume() {
  try {
    const saved = Number(window.localStorage.getItem(SOUND_VOLUME_KEY) ?? "1");
    return Number.isFinite(saved) ? clamp(saved, 0, 1.5) : 1;
  } catch {
    return 1;
  }
}

export const FPS_READOUT_KEY = "bev-fps-readout";
export function readFpsReadoutPreference() {
  // `?fps=1` turns the frame-rate readout on for this visit (handy when sending
  // someone a link to measure with), `?fps=0` forces it off; otherwise the
  // player's own saved choice holds, and it starts off.
  const override = new URLSearchParams(window.location.search).get("fps");
  if (override === "1") return true;
  if (override === "0") return false;
  try {
    return window.localStorage.getItem(FPS_READOUT_KEY) === "1";
  } catch {
    return false;
  }
}

export function readSkyPresetFromUrl() {
  const requested = new URLSearchParams(window.location.search).get("sky");
  return SKY_PRESETS.some((preset) => preset.id === requested) ? requested as string : "live";
}

export function readCameraModeFromUrl(): CameraMode {
  return parseCameraModeParam(new URLSearchParams(window.location.search).get("cam"));
}

const PORTRAIT_PHONE_QUERY = "(max-width: 700px) and (orientation: portrait)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function subscribeToPortraitPhone(onChange: () => void) {
  const query = window.matchMedia(PORTRAIT_PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function readPortraitPhone() {
  return window.matchMedia(PORTRAIT_PHONE_QUERY).matches;
}

export function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function readReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

// Latched once per page visit from Dhaka's local solar elevation (matching the
// pre-paint inline script in layout.tsx, independent of any `?sky=` preset) so
// `/api/weather` resolving or refreshing never flips the welcome painting.
let latchedWelcomeLiveIsDay: boolean | null = null;
export function readWelcomeLiveIsDay(): boolean {
  if (latchedWelcomeLiveIsDay !== null) return latchedWelcomeLiveIsDay;
  const bootLiveDay = document.documentElement.dataset.initialLiveDay;
  if (bootLiveDay === "1" || bootLiveDay === "0") {
    latchedWelcomeLiveIsDay = bootLiveDay === "1";
    return latchedWelcomeLiveIsDay;
  }
  const elevationDeg = THREE.MathUtils.radToDeg(solarPosition(new Date()).elevation);
  latchedWelcomeLiveIsDay = elevationDeg > -0.8;
  return latchedWelcomeLiveIsDay;
}

let latchedOpeningBird: BirdId | null = null;
export function readOpeningBird(): BirdId {
  if (latchedOpeningBird !== null) return latchedOpeningBird;
  latchedOpeningBird = readBird();
  return latchedOpeningBird;
}

let latchedOpeningArt: "dawn" | "dusk" | null = null;
export function readOpeningTitleArt(): "dawn" | "dusk" {
  if (latchedOpeningArt !== null) return latchedOpeningArt;
  const bootArt = document.documentElement.dataset.initialArt;
  if (bootArt === "dawn" || bootArt === "dusk") {
    latchedOpeningArt = bootArt;
    return latchedOpeningArt;
  }
  const sky = readSkyPresetFromUrl();
  latchedOpeningArt = sky === "dusk" || sky === "night" || (sky === "live" && !readWelcomeLiveIsDay()) ? "dusk" : "dawn";
  return latchedOpeningArt;
}
