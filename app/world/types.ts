import * as THREE from "three";

export type WaterRibbon = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
export type MapStatus = "loading" | "live" | "fallback";
export type MapPoint = [number, number];
export type OsmMapData = {
  source: "OpenStreetMap";
  fetchedAt: string;
  buildings: Array<{ id: number; points: MapPoint[]; height: number; name: string | null }>;
  roads: Array<{ id: number; points: MapPoint[]; kind: string; name: string | null }>;
  water: Array<{ id: number; points: MapPoint[]; area: boolean }>;
  metroLines?: MapPoint[][];
  metroStations?: Array<{ id: number; name: string | null; point: MapPoint }>;
};
export type WorldLabelEntry = {
  sprite: THREE.Sprite;
  fadeNear: number;
  fadeFar: number;
  maxOpacity: number;
  redraw: () => void;
};
