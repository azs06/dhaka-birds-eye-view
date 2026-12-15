import type { MapPoint } from "../world/types";

export function soundscapeAt(x: number, z: number, stations: MapPoint[], wooded: boolean, water: number) {
  if (stations.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 245)) return "metro";
  if (x > -2400 && x < 50 && Math.abs(z - (7350 + (x + 860) * .6)) < 355) return "river";
  if (wooded) return "park";
  if (Math.hypot(x + 980, z - 6740) < 1350) return "old";
  return water > .42 ? "lake" : "city";
}

export type Soundscape = ReturnType<typeof soundscapeAt>;
