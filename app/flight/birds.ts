// The birds a player can fly as. Each is a model built by
// scripts/create-birds.mjs on one shared skeleton, so they differ here only in
// size and in how busily they flap; the flight physics is the same for all.

import type { Strings } from "../i18n";

export type BirdId = "crow" | "doel" | "shalik" | "chil" | "tiya" | "machhranga";

export type Bird = {
  id: BirdId;
  model: string;
  name: keyof Strings;
  note: keyof Strings;
  // Body, accent and bill colours, shown as a swatch beside the name.
  swatch: [string, string, string];
  // World metres at full glide, and the same span in the unscaled GLB.
  wingspan: number;
  modelSpan: number;
  // Body origin above the toes in the blended rest pose, in metres.
  perchHeight: number;
  // Wingbeat speed relative to the crow, and how much of the cruise is flapping
  // rather than gliding: a kite soars, a parakeet never stops beating.
  flapRate: number;
  cruiseFlap: number;
};

export const BIRDS: Bird[] = [
  { id: "crow", model: "/models/dhaka-house-crow.glb", name: "birdCrow", note: "birdCrowNote", swatch: ["#1d232b", "#82827d", "#14171a"], wingspan: 2.55, modelSpan: 12.524, perchHeight: 0.254, flapRate: 0.86, cruiseFlap: 0.1 },
  { id: "doel", model: "/models/bird-doel.glb", name: "birdDoel", note: "birdDoelNote", swatch: ["#1c2333", "#eeece4", "#15171b"], wingspan: 2.02, modelSpan: 10.862, perchHeight: 0.222, flapRate: 1.12, cruiseFlap: 0.18 },
  { id: "shalik", model: "/models/bird-shalik.glb", name: "birdShalik", note: "birdShalikNote", swatch: ["#74513a", "#1f2126", "#e6b422"], wingspan: 2.25, modelSpan: 11.506, perchHeight: 0.243, flapRate: 1.02, cruiseFlap: 0.15 },
  { id: "chil", model: "/models/bird-chil.glb", name: "birdChil", note: "birdChilNote", swatch: ["#6c4c36", "#a98b68", "#dcb63c"], wingspan: 2.98, modelSpan: 15.776, perchHeight: 0.236, flapRate: 0.66, cruiseFlap: 0.04 },
  { id: "tiya", model: "/models/bird-tiya.glb", name: "birdTiya", note: "birdTiyaNote", swatch: ["#62b03c", "#3fa9a6", "#d43c30"], wingspan: 2.4, modelSpan: 11.817, perchHeight: 0.24, flapRate: 1.1, cruiseFlap: 0.18 },
  { id: "machhranga", model: "/models/bird-machhranga.glb", name: "birdMachhranga", note: "birdMachhrangaNote", swatch: ["#2aa6c8", "#8d4c2b", "#d2422e"], wingspan: 2.12, modelSpan: 10.908, perchHeight: 0.236, flapRate: 1.05, cruiseFlap: 0.16 },
];

export const DEFAULT_BIRD: BirdId = "crow";

export function birdById(id: BirdId) {
  return BIRDS.find((bird) => bird.id === id) ?? BIRDS[0];
}

// The chosen bird lives outside React for the same reason the language does:
// the 3D scene is built once and swaps models through a ref.
const BIRD_STORAGE_KEY = "bev-bird";
const birdListeners = new Set<() => void>();
let chosenBird: BirdId | null = null;

export function isBirdId(value: string | null | undefined): value is BirdId {
  return BIRDS.some((bird) => bird.id === value);
}

/** Explicit choice, then `?bird=`, then the saved choice, then the crow. */
export function readBird(): BirdId {
  if (chosenBird) return chosenBird;
  const requested = new URLSearchParams(window.location.search).get("bird");
  if (isBirdId(requested)) return requested;
  try {
    const saved = window.localStorage.getItem(BIRD_STORAGE_KEY);
    if (isBirdId(saved)) return saved;
  } catch {
    // Storage can be blocked; fall through to the default.
  }
  return DEFAULT_BIRD;
}

export function chooseBird(id: BirdId) {
  chosenBird = id;
  try {
    window.localStorage.setItem(BIRD_STORAGE_KEY, id);
  } catch {
    // The choice still holds for this visit.
  }
  birdListeners.forEach((listener) => listener());
}

export function subscribeToBird(listener: () => void) {
  birdListeners.add(listener);
  return () => {
    birdListeners.delete(listener);
  };
}
