import * as THREE from "three";
import {
  buildElevatedRoadCorridor,
  ELEVATED_ROAD_TRIM_WAY_IDS,
  ELEVATED_ROAD_WAY_IDS,
  type ElevatedRoadLayout,
  groundRunsOfTrimmedWay,
  layoutElevatedRoads,
} from "./elevated-roads";
import {
  buildMetroCorridor,
  type MetroCorridorIndex,
  metroGirderSampleCount,
  type MetroStationFootprint,
} from "./metro-corridor";
import { coordinatesToWorld } from "./geo";
import { MRT_LINE_6_STATIONS } from "./landmark-data";
import type { MapPoint, OsmMapData } from "./types";

export function trafficRoadLength(points: MapPoint[]) {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  }
  return length;
}

// The elevated-road table projected into world metres, and the clearance index
// over it. Both depend only on the table, so they are worked out once.
let elevatedRoadLayoutCache: ElevatedRoadLayout[] | null = null;
export function elevatedRoadLayouts() {
  elevatedRoadLayoutCache ??= layoutElevatedRoads((lat, lon) => {
    const world = coordinatesToWorld(lat, lon);
    return [world.x, world.y];
  });
  return elevatedRoadLayoutCache;
}
/**
 * What is left of a road at ground level: nothing of a way rebuilt as an
 * elevated deck, and only the stretches beyond the deck of a way that a
 * bridge approach trims. Every other road is returned whole.
 */
export function groundRunsOfRoad(road: { id: number; points: MapPoint[] }): MapPoint[][] {
  if (ELEVATED_ROAD_WAY_IDS.has(road.id)) return [];
  const trimmedBy = ELEVATED_ROAD_TRIM_WAY_IDS.get(road.id);
  if (trimmedBy === undefined) return [road.points];
  return groundRunsOfTrimmedWay(elevatedRoadLayouts()[trimmedBy], road.points);
}
/** The one stretch of a road that ground traffic drives: its longest ground run. */
export function longestGroundRun(road: { id: number; points: MapPoint[] }): MapPoint[] | null {
  if (!ELEVATED_ROAD_WAY_IDS.has(road.id) && !ELEVATED_ROAD_TRIM_WAY_IDS.has(road.id)) return road.points;
  let best: MapPoint[] | null = null;
  let bestLength = 0;
  for (const run of groundRunsOfRoad(road)) {
    const length = trafficRoadLength(run);
    if (length > bestLength) [best, bestLength] = [run, length];
  }
  return best;
}
let elevatedRoadCorridorCache: MetroCorridorIndex | null = null;
export function elevatedRoadCorridor() {
  elevatedRoadCorridorCache ??= buildElevatedRoadCorridor(elevatedRoadLayouts());
  return elevatedRoadCorridorCache;
}

export function createMetroCorridor(
  metroLines?: OsmMapData["metroLines"],
  metroStations?: OsmMapData["metroStations"],
) {
  const fallbackSpecs = MRT_LINE_6_STATIONS.map((station) => {
    const world = coordinatesToWorld(station.lat, station.lon);
    return { x: world.x, z: world.y };
  });
  const line = metroLines?.[0];
  const controlPoints = line && line.length >= 2
    ? line.map(([x, z]) => new THREE.Vector3(x, 18, z))
    : fallbackSpecs.map((station) => new THREE.Vector3(station.x, 18, station.z));
  const curve = new THREE.CatmullRomCurve3(controlPoints, false, "centripetal", 0.28);
  const samples = metroGirderSampleCount(curve.getLength());
  const sampledCenterline: MapPoint[] = [];
  for (let index = 0; index <= samples; index++) {
    const point = curve.getPointAt(index / samples);
    sampledCenterline.push([point.x, point.z]);
  }
  const stationSpecs = metroStations && metroStations.length >= 2
    ? metroStations.map((station) => ({ x: station.point[0], z: station.point[1] }))
    : fallbackSpecs;
  const PROJECTION_SAMPLES = 1600;
  const projectedStations: MetroStationFootprint[] = [];
  for (const spec of stationSpecs) {
    let bestU = 0;
    let bestDistanceSquared = Infinity;
    for (let index = 0; index <= PROJECTION_SAMPLES; index++) {
      const sample = curve.getPointAt(index / PROJECTION_SAMPLES);
      const distanceSquared = (sample.x - spec.x) ** 2 + (sample.z - spec.z) ** 2;
      if (distanceSquared < bestDistanceSquared) {
        bestDistanceSquared = distanceSquared;
        bestU = index / PROJECTION_SAMPLES;
      }
    }
    if (bestDistanceSquared >= 200 * 200) continue;
    const point = curve.getPointAt(bestU);
    const tangent = curve.getTangentAt(bestU);
    const tangentLength = Math.hypot(tangent.x, tangent.z) || 1;
    projectedStations.push({
      x: point.x,
      z: point.z,
      tx: tangent.x / tangentLength,
      tz: tangent.z / tangentLength,
    });
  }
  // Every caller clears buildings and trees off this index, so the elevated
  // roads ride along with the metro viaduct at all of those sites.
  const metro = buildMetroCorridor(sampledCenterline, projectedStations);
  const elevated = elevatedRoadCorridor();
  const corridor: MetroCorridorIndex = {
    blocksCircle: (x, z, radius, viaductClearance) => metro.blocksCircle(x, z, radius, viaductClearance) || elevated.blocksCircle(x, z, radius),
    blocksPolygon: (points, viaductClearance) => metro.blocksPolygon(points, viaductClearance) || elevated.blocksPolygon(points),
  };
  return corridor;
}
