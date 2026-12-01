import * as THREE from "three";
import { clamp, distanceToSegmentSquared, pointInPolygon, polygonArea2D } from "../../lib/math";
import { createMainThreadYielder } from "../../lib/scheduling";
import { inAirportClearance } from "../airfields";
import type { BuildingCollider } from "../colliders";
import { coordinatesToWorld, FLIGHT_EXTENT } from "../geo";
import { AREA_LANDMARKS } from "../landmark-data";
import { addRoadNetworkMeshes, proceduralFallbackRoads, waterLineWidth } from "../roads";
import { createMetroCorridor } from "../transit-corridors";
import type { MapPoint, OsmMapData } from "../types";

type AvoidanceSegment = { x1: number; z1: number; x2: number; z2: number; radius: number; asphaltHalf?: number };
type TileRoadSegment = { x1: number; z1: number; x2: number; z2: number; length: number; asphaltHalf: number; major: boolean };
type TileShoreSegment = { x1: number; z1: number; x2: number; z2: number; length: number };

// Numeric cell keys: every placement test of every streamed tile looks up a
// few cells, and building a `${x}:${z}` string per lookup was measurable.
// Exact for cell indices within ±2²⁰, far beyond the map at any cell size.
const spatialKey = (cellX: number, cellZ: number) => (cellX + 0x100000) * 0x200000 + (cellZ + 0x100000);

/** Buckets roads, water and mapped buildings into grids, and returns the placement tests built on them. */
export async function buildSpatialIndex(
  scene: THREE.Scene,
  data: OsmMapData,
  osmColliders: BuildingCollider[],
  isCancelled: () => boolean,
  tileSize: number,
) {
  const majorRoads = new Set(["motorway", "trunk", "primary", "secondary"]);

  const spatialCellSize = 180;
  const roadGrid = new Map<number, AvoidanceSegment[]>();
  const waterGrid = new Map<number, AvoidanceSegment[]>();
  const waterAreaGrid = new Map<number, MapPoint[][]>();
  const colliderGrid = new Map<number, BuildingCollider[]>();
  const tileRoadSegments = new Map<number, TileRoadSegment[]>();
  const tileShoreSegments = new Map<number, TileShoreSegment[]>();
  // Longer slices than the default: each yield is a nested setTimeout that the
  // browser clamps to ~4 ms, and this pass yields a few thousand times. Ten
  // milliseconds of work still leaves room for a 60 fps frame in between.
  const yieldIfNeeded = createMainThreadYielder(10);
  const roads = data.roads.length > 0 ? data.roads : proceduralFallbackRoads();
  const addToGrid = <T,>(grid: Map<number, T[]>, item: T, minX: number, maxX: number, minZ: number, maxZ: number) => {
    for (let cellX = Math.floor(minX / spatialCellSize); cellX <= Math.floor(maxX / spatialCellSize); cellX++) {
      for (let cellZ = Math.floor(minZ / spatialCellSize); cellZ <= Math.floor(maxZ / spatialCellSize); cellZ++) {
        const key = spatialKey(cellX, cellZ);
        const entries = grid.get(key);
        if (entries) entries.push(item);
        else grid.set(key, [item]);
      }
    }
  };
  const addToTileSpan = <T,>(grid: Map<number, T[]>, item: T, x1: number, z1: number, x2: number, z2: number, pad = 18) => {
    const minTX = Math.round((Math.min(x1, x2) - pad) / tileSize);
    const maxTX = Math.round((Math.max(x1, x2) + pad) / tileSize);
    const minTZ = Math.round((Math.min(z1, z2) - pad) / tileSize);
    const maxTZ = Math.round((Math.max(z1, z2) + pad) / tileSize);
    for (let tx = minTX; tx <= maxTX; tx++) {
      for (let tz = minTZ; tz <= maxTZ; tz++) {
        const key = spatialKey(tx, tz);
        const entries = grid.get(key);
        if (entries) entries.push(item);
        else grid.set(key, [item]);
      }
    }
  };
  for (const road of roads) {
    const isMajor = majorRoads.has(road.kind);
    const radius = isMajor ? 13 : road.kind === "service" ? 5 : 7.5;
    const asphaltHalf = isMajor
      ? (road.kind === "motorway" || road.kind === "trunk" ? 8.5 : 7.0)
      : road.kind === "service" ? 2.1 : 3.75;
    for (let index = 1; index < road.points.length; index++) {
      const [x1, z1] = road.points[index - 1];
      const [x2, z2] = road.points[index];
      const segment = { x1, z1, x2, z2, radius, asphaltHalf };
      addToGrid(roadGrid, segment, Math.min(x1, x2) - 42, Math.max(x1, x2) + 42, Math.min(z1, z2) - 42, Math.max(z1, z2) + 42);
      const length = Math.hypot(x2 - x1, z2 - z1);
      if (length >= 18) {
        addToTileSpan(tileRoadSegments, { x1, z1, x2, z2, length, asphaltHalf, major: isMajor }, x1, z1, x2, z2, asphaltHalf + 8);
      }
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  if (data.roads.length === 0 && !scene.userData.proceduralRoadFallback) {
    const roadFallback = new THREE.Group();
    roadFallback.name = "Greater Dhaka procedural road fallback";
    await addRoadNetworkMeshes(roadFallback, roads, "Fallback", isCancelled, scene);
    scene.add(roadFallback);
    scene.userData.proceduralRoadFallback = roadFallback;
  }
  for (const feature of data.water) {
    let isMajorWaterBody = false;
    if (feature.area && feature.points.length >= 3) {
      const xs = feature.points.map(([x]) => x);
      const zs = feature.points.map(([, z]) => z);
      addToGrid(waterAreaGrid, feature.points, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs));
      isMajorWaterBody = polygonArea2D(feature.points) >= 3_500;
    }
    const isArea = feature.area && feature.points.length >= 3;
    // Undrawn drains do not hold buildings apart; narrow khals hold less.
    const lineWidth = isArea ? 8 : waterLineWidth(feature.points);
    const edgeCount = lineWidth === 0 ? 0 : isArea ? feature.points.length : feature.points.length - 1;
    for (let index = 0; index < edgeCount; index++) {
      const [x1, z1] = feature.points[index];
      const [x2, z2] = feature.points[(index + 1) % feature.points.length];
      const segment = { x1, z1, x2, z2, radius: lineWidth === 3 ? 6 : 10 };
      addToGrid(waterGrid, segment, Math.min(x1, x2) - 46, Math.max(x1, x2) + 46, Math.min(z1, z2) - 46, Math.max(z1, z2) + 46);
      if (isMajorWaterBody) {
        const length = Math.hypot(x2 - x1, z2 - z1);
        if (length >= 14) {
          addToTileSpan(tileShoreSegments, { x1, z1, x2, z2, length }, x1, z1, x2, z2, 14);
        }
      }
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  for (const collider of osmColliders) {
    addToGrid(
      colliderGrid,
      collider,
      collider.x - collider.halfWidth - 38,
      collider.x + collider.halfWidth + 38,
      collider.z - collider.halfDepth - 38,
      collider.z + collider.halfDepth + 38,
    );
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  const districtCenters = AREA_LANDMARKS.map((landmark) => {
    const world = coordinatesToWorld(landmark.lat, landmark.lon);
    return { x: world.x, z: world.y, intensity: clamp(landmark.altitude / 82, 0.45, 1.1) };
  });

  const metroCorridor = createMetroCorridor(data.metroLines, data.metroStations);
  const blockedByMap = (x: number, z: number, halfWidth: number, halfDepth: number) => {
    if (inAirportClearance(x, z, Math.max(halfWidth, halfDepth) + 12)) return true;
    if (metroCorridor.blocksCircle(x, z, Math.hypot(halfWidth, halfDepth))) return true;
    const key = spatialKey(Math.floor(x / spatialCellSize), Math.floor(z / spatialCellSize));
    // Plain loops over the cell lists, in the same order and with the same
    // tests as before, without a closure or an empty array per query.
    const waterAreas = waterAreaGrid.get(key);
    if (waterAreas) {
      for (const points of waterAreas) if (pointInPolygon(x, z, points)) return true;
    }
    const waterClearance = Math.max(halfWidth, halfDepth) + 10;
    const waterSegments = waterGrid.get(key);
    if (waterSegments) {
      for (const segment of waterSegments) {
        if (distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2) < waterClearance ** 2) return true;
      }
    }
    const roadSegments = roadGrid.get(key);
    if (roadSegments) {
      for (const segment of roadSegments) {
        const clearance = Math.max(halfWidth, halfDepth) + segment.radius;
        if (distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2) < clearance ** 2) return true;
      }
    }
    const mapped = colliderGrid.get(key);
    if (mapped) {
      for (const collider of mapped) {
        if (
          Math.abs(x - collider.x) < halfWidth + collider.halfWidth + 4 &&
          Math.abs(z - collider.z) < halfDepth + collider.halfDepth + 4
        ) return true;
      }
    }
    return false;
  };

  // Dedicated tree clearance: allows trunks right on sidewalks/shoulders and
  // lake embankments while keeping them out of asphalt, water bodies, metro
  // viaducts, airports, and building interiors.
  const pointInWaterArea = (x: number, z: number) => {
    const waterAreas = waterAreaGrid.get(spatialKey(Math.floor(x / spatialCellSize), Math.floor(z / spatialCellSize)));
    if (waterAreas) {
      for (const points of waterAreas) if (pointInPolygon(x, z, points)) return true;
    }
    return false;
  };
  const treeBlockedByMap = (x: number, z: number, canopyRadius: number) => {
    if (Math.abs(x) > FLIGHT_EXTENT.x - 16 || Math.abs(z) > FLIGHT_EXTENT.z - 16) return true;
    if (inAirportClearance(x, z, canopyRadius + 8)) return true;
    if (metroCorridor.blocksCircle(x, z, canopyRadius * 0.75)) return true;
    const key = spatialKey(Math.floor(x / spatialCellSize), Math.floor(z / spatialCellSize));
    const waterAreas = waterAreaGrid.get(key);
    if (waterAreas) {
      for (const points of waterAreas) if (pointInPolygon(x, z, points)) return true;
    }
    // Keep trunks slightly back from narrow canal/khal centerlines while letting
    // embankment trees stand close to lakeshores.
    const waterMargin = 3.2;
    const waterSegments = waterGrid.get(key);
    if (waterSegments) {
      for (const segment of waterSegments) {
        if (distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2) < waterMargin ** 2) return true;
      }
    }
    const roadSegments = roadGrid.get(key);
    if (roadSegments) {
      for (const segment of roadSegments) {
        const asphaltMargin = (segment.asphaltHalf ?? segment.radius * 0.5) + 1.2;
        if (distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2) < asphaltMargin ** 2) return true;
      }
    }
    const wallClearance = Math.max(1.4, canopyRadius * 0.42);
    const mapped = colliderGrid.get(key);
    if (mapped) {
      for (const collider of mapped) {
        if (
          Math.abs(x - collider.x) < collider.halfWidth + wallClearance &&
          Math.abs(z - collider.z) < collider.halfDepth + wallClearance
        ) return true;
      }
    }
    return false;
  };

  const roadHeadingAt = (x: number, z: number) => {
    const cellX = Math.floor(x / spatialCellSize);
    const cellZ = Math.floor(z / spatialCellSize);
    let nearest: AvoidanceSegment | null = null;
    let nearestDistance = 150 ** 2;
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
      for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
        const segments = roadGrid.get(spatialKey(cellX + offsetX, cellZ + offsetZ));
        if (!segments) continue;
        for (const segment of segments) {
          const distance = distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2);
          if (distance < nearestDistance) {
            nearest = segment;
            nearestDistance = distance;
          }
        }
      }
    }
    return nearest ? -Math.atan2(nearest.z2 - nearest.z1, nearest.x2 - nearest.x1) : 0;
  };
  return {
    tileRoadSegments, tileShoreSegments, yieldIfNeeded, spatialKey, districtCenters, blockedByMap,
    pointInWaterArea, treeBlockedByMap, roadHeadingAt,
  };
}
