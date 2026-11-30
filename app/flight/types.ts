import type { CameraMode } from "./camera-mode";
import type { LandmarkModuleStats } from "../world/landmark-data";

// Discrete flight verbs, shared by the keyboard handler and the touch HUD so both
// input methods drive one implementation instead of two that can drift apart.
export type FlightActions = {
  flap: () => void;
  togglePerch: () => void;
  toggleCamera: () => void;
  selectCamera: (mode: CameraMode) => void;
  rotateIsometric: (quarterTurns: number) => void;
  cycleInspection: () => void;
  releaseInspection: () => boolean;
  setHold: (code: string, held: boolean) => void;
  setAxes: (turn: number, climb: number) => void;
  /** Move the bird to a launch site while the title screen is still up. */
  spawnAt: (lat: number, lon: number, alt: number) => void;
  /** Current spot in the sky, for building a shareable link back to it. */
  readView: () => { lat: number; lon: number; alt: number; yaw: number };
};
export type BirdFlightWindow = Window & {
  __birdFlightDiagnostics?: () => {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    objects: number;
    proceduralTiles: number;
    visibleTiles: number;
    farTiles: number;
    maxFrameMs: number;
    longFrames: number;
    mapBuildMs: number | null;
    /** Per landmark module (app/landmarks): triangles and draw calls after baking. */
    landmarkModules: Record<string, LandmarkModuleStats>;
    trafficVehicles: number;
    trafficTickHz: number;
    /**
     * Development builds only: shader programs a draw had to link since the
     * last take-off, i.e. variants the warm-up missed (each one a hitch).
     * Stays empty while warm-up covers everything the flight draws.
     */
    lateShaderPrograms?: { name: string; cacheKey: string }[];
    /**
     * Development builds only: bytes of world buffers uploaded ahead of
     * their first draw, and sectors near the bird still queued for it.
     */
    sectorUploads?: { uploadedBytes: number; queuedSectors: number };
    /** Live landing-approach state, for tuning the flare without a debugger. */
    landing: {
      speed: number;
      perch: string | null;
      distance: number;
      committed: boolean;
      position: { x: number; y: number; z: number };
    };
  };
};
