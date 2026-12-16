import type { createFrameSamples } from "./frame-samples";
import type { Conditions } from "../atmosphere/seasons";
import type { Lens } from "./photography";
import type { CameraMode } from "./camera-mode";
import type { BirdBehavior, BirdCallType, FlockDensity, FlockEconomySnapshot, FlockFeedEvent, NpcBirdSnapshot, WildlifeDirective } from "./npc-types";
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
  setConditions: (next: Conditions) => void;
  setLens: (next: Lens | null) => void;
  capturePhoto: (postcard?: string) => Promise<Blob | null>;
  readView: () => { lat: number; lon: number; alt: number; yaw: number };
  readFlightSnapshot: () => { altitude: number; speed: number; verticalSpeed: number; resting: boolean; waterNearby: number; wooded: boolean };
  readNpcSnapshots: () => NpcBirdSnapshot[];
  readNpcEconomy: () => FlockEconomySnapshot;
  drainNpcEvents: () => FlockFeedEvent[];
  applyNpcDirective: (directive: WildlifeDirective) => void;
  emitHeroCall: (callType: BirdCallType) => number;
  setNpcsEnabled: (enabled: boolean) => void;
  setNpcDensity: (density: FlockDensity) => void;
};
export type BirdFlightWindow = Window & {
  __birdFlightDiagnostics?: () => {
    frames: ReturnType<ReturnType<typeof createFrameSamples>["read"]>;
    renderer: "webgl";
    calls: number;
    triangles: number;
    shadowPasses: number;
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
    /** Live landing-approach state, for tuning the flare without a debugger. */
    landing: {
      speed: number;
      perch: string | null;
      distance: number;
      committed: boolean;
      position: { x: number; y: number; z: number };
    };
    npcs: {
      enabled: boolean;
      count: number;
      nearbyCount: number;
      behaviors: Record<string, BirdBehavior>;
    };
  };
};
