import type * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import type { DhakaLandmark } from "../landmark-data";
import type { LandmarkFootprint } from "../dhaka-landmark-footprints";
import type { LandmarkDetail } from "./detail-group";
import type { LandmarkToolkit } from "./toolkit";
import type { LandmarkFootprints } from "./footprints";

// Names the orchestrator (index.ts) owns and hands to the lifted pieces.
export type LandmarkSetup = {
  scene: THREE.Scene;
  root: THREE.Group;
  footprintByKind: Map<string, LandmarkFootprint>;
  proceduralKinds: Set<DhakaLandmark["kind"]>;
};

// What one landmark's builder sees beyond the shared toolkit: the landmark,
// its detail group and the per-landmark collider helpers of the main loop.
export type LandmarkSite = {
  anchor: LandmarkDetail["anchor"];
  partOutline: LandmarkDetail["outline"];
  group: LandmarkDetail["group"];
  slab: LandmarkDetail["slab"];
  solid: (x: number, z: number, half: number, solidTop: number) => void;
  perchTarget: [number, number];
  clearSite: (x: number, z: number, halfX: number, halfZ: number) => void;
  colliderTop: number;
  walls: LandmarkDetail["walls"];
  frame: LandmarkDetail["frame"];
  solidBox: (x: number, z: number, halfX: number, halfZ: number, boxTop: number) => void;
  solidTiles: (x0: number, x1: number, z0: number, z1: number, boxTop: number, cell?: number) => void;
  boundsCollider: boolean;
  landmark: DhakaLandmark;
  toLocal: (lat: number, lon: number) => [number, number];
  cosH: number;
  sinH: number;
  clearOval: (x: number, z: number, radiusX: number, radiusZ: number, pad?: number) => void;
  colliders: BuildingCollider[];
};

export type LandmarkBuildContext = LandmarkToolkit & LandmarkFootprints & LandmarkSite;
