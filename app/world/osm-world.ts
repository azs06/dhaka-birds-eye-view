import { createWaterMaterial } from "./water";
import * as THREE from "three";
import { clamp, distanceToSegmentSquared, pointInPolygon, polygonArea2D, seededRandom, smoothRange } from "../lib/math";
import { createMainThreadYielder } from "../lib/scheduling";
import { inAirportClearance } from "./airfields";
import type { BuildingCollider } from "./colliders";
import { applyFoliageWind, createFoliageCrownGeometry } from "./foliage";
import { coordinatesToWorld, FLIGHT_EXTENT } from "./geo";
import { DHAKA_PARKS, inDhakaPark } from "./green-space";
import { mergeIntoMeshBatches } from "./mesh-batches";
import { applyNightWindows } from "./night-windows";
import { addRoadNetworkMeshes, clipWaterwayOutsideAreas, waterLineWidth } from "./roads";
import { createTrafficSimulation, type TrafficSimulation } from "./traffic";
import { landwardEdges, type ShoreBanks } from "./shore-field";
import { createMetroCorridor } from "./transit-corridors";
import type { MapPoint, OsmMapData } from "./types";
import type { CanalRuns } from "./waterways";

/** Canal runs are sampled this often (m) against road clearances (the narrowest road's is ~7.6 m across). */
const CANAL_ROAD_STEP = 2.5;
/** Canal runs further apart than this (m) start a new chain: a patrol turns round there rather than crossing. */
const CANAL_CHAIN_GAP = 40;
/** Chains shorter than this (m) are left out: a patrol steps 75 m along, and a stub would turn it round every pick. */
const CANAL_MIN_CHAIN = 150;

export function polygonShape(points: MapPoint[]) {
  const shape = new THREE.Shape();
  points.forEach(([x, z], index) => {
    if (index === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  return shape;
}

async function selectSpatiallyEvenBuildings(
  buildings: OsmMapData["buildings"],
  isCancelled: () => boolean,
  budget = 5_200,
) {
  const tileSize = 380;
  const perTile = 24;
  const tiles = new Map<string, Array<{ building: OsmMapData["buildings"][number]; score: number }>>();
  const yieldIfNeeded = createMainThreadYielder();
  for (const building of buildings) {
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
    if (building.points.length < 3 || building.points.length > 96) continue;
    let x = 0;
    let z = 0;
    for (const point of building.points) {
      x += point[0];
      z += point[1];
    }
    x /= building.points.length;
    z /= building.points.length;
    if (Math.abs(x) > FLIGHT_EXTENT.x + 500 || Math.abs(z) > FLIGHT_EXTENT.z + 500) continue;
    const key = `${Math.floor(x / tileSize)}:${Math.floor(z / tileSize)}`;
    const score = Math.abs(Math.imul(building.id || 1, 2_654_435_761));
    const entries = tiles.get(key) ?? [];
    if (entries.length < perTile) {
      entries.push({ building, score });
      tiles.set(key, entries);
      continue;
    }
    let worstIndex = 0;
    for (let index = 1; index < entries.length; index++) {
      if (entries[index].score > entries[worstIndex].score) worstIndex = index;
    }
    if (score < entries[worstIndex].score) entries[worstIndex] = { building, score };
  }
  const tileEntries = [...tiles.values()];
  const selected: OsmMapData["buildings"] = [];
  for (let index = 0; index < perTile && selected.length < budget; index++) {
    for (const entries of tileEntries) {
      if (entries[index]) selected.push(entries[index].building);
      if (selected.length >= budget) break;
    }
    await yieldIfNeeded(isCancelled);
  }
  return selected;
}

export async function addOpenStreetMapWorld(scene: THREE.Scene, data: OsmMapData, isCancelled: () => boolean) {
  const root = new THREE.Group();
  root.name = "Live OpenStreetMap world";
  // Keep the incoming OSM world hidden until every batch is built so it never
  // overlaps and z-fights with the fallback world mid-load.
  root.visible = false;
  scene.add(root);
  const colliders: BuildingCollider[] = [];
  const roofs: Array<Pick<BuildingCollider, "x" | "z" | "top">> = [];
  const yieldIfNeeded = createMainThreadYielder();

  const clearanceCellSize = 180;
  const clearanceKey = (cellX: number, cellZ: number) => `${cellX}:${cellZ}`;
  const waterAreaClearanceGrid = new Map<string, MapPoint[][]>();
  const addToClearanceGrid = <T,>(grid: Map<string, T[]>, item: T, minX: number, maxX: number, minZ: number, maxZ: number) => {
    for (let cellX = Math.floor(minX / clearanceCellSize); cellX <= Math.floor(maxX / clearanceCellSize); cellX++) {
      for (let cellZ = Math.floor(minZ / clearanceCellSize); cellZ <= Math.floor(maxZ / clearanceCellSize); cellZ++) {
        const key = clearanceKey(cellX, cellZ);
        const entries = grid.get(key);
        if (entries) entries.push(item);
        else grid.set(key, [item]);
      }
    }
  };
  const inWaterAreaOsm = (x: number, z: number) => {
    const key = clearanceKey(Math.floor(x / clearanceCellSize), Math.floor(z / clearanceCellSize));
    return (waterAreaClearanceGrid.get(key) ?? []).some((points) => pointInPolygon(x, z, points));
  };

  const waterAreas: THREE.BufferGeometry[] = [];
  const waterLines: THREE.BufferGeometry[] = [];
  /** The drawn runs of each 8 m waterway, kept for the kingfishers' canal lookup (built once the road grid is in). */
  const canalLandRuns: Array<Array<[number, number, number, number]>> = [];
  // Dhaka's water is not one clean teal. City lakes are dull algae green, the
  // Buriganga, Turag and Balu round the edge run grey-brown, and the hundreds
  // of small ponds are pale and murky. Tint each polygon by size and place
  // through vertex colours, so the merged batches stay one material.
  // (Kept darker and greyer than park turf, or a lake reads as a lawn.)
  const lakeTint = new THREE.Color(0x445e57);
  const riverTint = new THREE.Color(0x555a50);
  const pondTint = new THREE.Color(0x6c7a68);
  const waterTint = new THREE.Color();
  const cityCoreSouthWest = coordinatesToWorld(23.7150, 90.3500);
  const cityCoreNorthEast = coordinatesToWorld(23.8800, 90.4560);
  const applyWaterVertexColor = (geometry: THREE.BufferGeometry, tint: THREE.Color) => {
    const vertexCount = geometry.getAttribute("position").count;
    const tints = new Float32Array(vertexCount * 3);
    for (let index = 0; index < vertexCount; index++) tint.toArray(tints, index * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(tints, 3));
  };
  for (const feature of data.water) {
    if (!feature.area || feature.points.length < 3) continue;
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
    const waterJitter = (Math.abs(feature.id) % 7) * 0.008;
    const geometry = new THREE.ShapeGeometry(polygonShape(feature.points));
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0.48 + waterJitter, 0);
    const area = polygonArea2D(feature.points);
    let centerX = 0;
    let centerZ = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of feature.points) {
      centerX += x;
      centerZ += z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    addToClearanceGrid(waterAreaClearanceGrid, feature.points, minX, maxX, minZ, maxZ);
    centerX /= feature.points.length;
    centerZ /= feature.points.length;
    const inCityCore = centerX > cityCoreSouthWest.x && centerX < cityCoreNorthEast.x
      && centerZ > cityCoreNorthEast.y && centerZ < cityCoreSouthWest.y;
    if (area >= 60_000 && !inCityCore) waterTint.copy(riverTint);
    else waterTint.copy(pondTint).lerp(lakeTint, smoothRange(area, 2_500, 30_000));
    waterTint.offsetHSL(0, 0, ((Math.abs(feature.id) % 5) - 2) * 0.012);
    applyWaterVertexColor(geometry, waterTint);
    waterAreas.push(geometry);
  }
  for (const feature of data.water) {
    if (feature.area) continue;
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
    const ribbonWidth = waterLineWidth(feature.points);
    if (ribbonWidth === 0) continue;
    const waterJitter = (Math.abs(feature.id) % 7) * 0.008;
    waterTint.copy(ribbonWidth >= 8 ? riverTint : lakeTint);
    waterTint.offsetHSL(0, 0, ((Math.abs(feature.id) % 5) - 2) * 0.012);
    const landRuns = clipWaterwayOutsideAreas(feature.points, ribbonWidth, inWaterAreaOsm);
    if (ribbonWidth >= 8) canalLandRuns.push(landRuns);
    for (let index = 0; index < landRuns.length; index++) {
      const [x1, z1, x2, z2] = landRuns[index];
      const length = Math.hypot(x2 - x1, z2 - z1);
      if (length < 1) continue;
      // Sit below waterAreas (0.48+) and above park paths (0.28) so shoreline
      // tucks stay cleanly beneath river/lake polygons without z-fighting.
      const geometry = new THREE.PlaneGeometry(length, ribbonWidth);
      geometry.rotateX(-Math.PI / 2);
      geometry.rotateY(-Math.atan2(z2 - z1, x2 - x1));
      geometry.translate((x1 + x2) / 2, 0.4 + waterJitter * 0.5 + (index & 1) * 0.004, (z1 + z2) / 2);
      applyWaterVertexColor(geometry, waterTint);
      waterLines.push(geometry);
    }
  }
  // Banks for the surf, once every polygon is in the grid so shared river seams can be dropped.
  const shoreBanks: ShoreBanks = [];
  for (const feature of data.water) {
    if (!feature.area || feature.points.length < 3) continue;
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
    landwardEdges(feature.points, (x, z) => {
      const key = clearanceKey(Math.floor(x / clearanceCellSize), Math.floor(z / clearanceCellSize));
      return (waterAreaClearanceGrid.get(key) ?? []).some((points) => points !== feature.points && pointInPolygon(x, z, points));
    }, shoreBanks);
  }
  const waterAreaMaterial = createWaterMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 0.7,
    clearcoatRoughness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: 0,
    polygonOffsetUnits: 0,
  }, data.water.filter(feature => feature.area).map(feature => feature.points));
  await mergeIntoMeshBatches(root, waterAreas, waterAreaMaterial, "OSM water areas", isCancelled);
  await mergeIntoMeshBatches(root, waterLines, waterAreaMaterial, "OSM waterways", isCancelled);

  await addRoadNetworkMeshes(root, data.roads, "OSM", isCancelled, scene);

  const verticalGroup = new THREE.Group();
  verticalGroup.name = "OSM vertical skyline";
  root.add(verticalGroup);

  // Roads and water are ground-level features. Reject any building footprint that would
  // sit on top of them so extruded walls never occlude the asphalt or the lake surface.
  // The clearance radii mirror the rendered road/water widths from the mesh passes above.
  type ClearanceSegment = { x1: number; z1: number; x2: number; z2: number; radius: number };
  const roadClearanceGrid = new Map<string, ClearanceSegment[]>();
  const waterClearanceGrid = new Map<string, ClearanceSegment[]>();
  const majorRoadKinds = new Set(["motorway", "trunk", "primary", "secondary"]);
  const localRoadKinds = new Set(["tertiary", "residential", "unclassified", "service"]);
  for (const road of data.roads) {
    const major = majorRoadKinds.has(road.kind);
    const surfaceWidth = major ? (road.kind === "motorway" || road.kind === "trunk" ? 17 : 14) : localRoadKinds.has(road.kind) ? 7.5 : 4.2;
    const shoulder = major ? 5.5 : 2.4;
    const radius = (surfaceWidth + shoulder) / 2 + 0.5;
    for (let index = 1; index < road.points.length; index++) {
      const [x1, z1] = road.points[index - 1];
      const [x2, z2] = road.points[index];
      addToClearanceGrid(roadClearanceGrid, { x1, z1, x2, z2, radius }, Math.min(x1, x2) - radius, Math.max(x1, x2) + radius, Math.min(z1, z2) - radius, Math.max(z1, z2) + radius);
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  for (const feature of data.water) {
    const waterIsArea = feature.area && feature.points.length >= 3;
    const waterWidth = waterIsArea ? 8 : waterLineWidth(feature.points);
    const waterRadius = waterWidth === 3 ? 3 : 6;
    const waterEdgeCount = waterWidth === 0 ? 0 : waterIsArea ? feature.points.length : feature.points.length - 1;
    for (let index = 0; index < waterEdgeCount; index++) {
      const [x1, z1] = feature.points[index];
      const [x2, z2] = feature.points[(index + 1) % feature.points.length];
      addToClearanceGrid(waterClearanceGrid, { x1, z1, x2, z2, radius: waterRadius }, Math.min(x1, x2) - waterRadius, Math.max(x1, x2) + waterRadius, Math.min(z1, z2) - waterRadius, Math.max(z1, z2) + waterRadius);
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  const footprintBlockedByGround = (x: number, z: number, halfWidth: number, halfDepth: number) => {
    if (inWaterAreaOsm(x, z)) return true;
    const key = clearanceKey(Math.floor(x / clearanceCellSize), Math.floor(z / clearanceCellSize));
    const reach = Math.min(Math.max(halfWidth, halfDepth), (halfWidth + halfDepth) * 0.62);
    for (const segment of waterClearanceGrid.get(key) ?? []) {
      const clearance = reach + segment.radius;
      if (distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2) < clearance ** 2) return true;
    }
    for (const segment of roadClearanceGrid.get(key) ?? []) {
      const clearance = reach + segment.radius;
      if (distanceToSegmentSquared(x, z, segment.x1, segment.z1, segment.x2, segment.z2) < clearance ** 2) return true;
    }
    return false;
  };

  const metroCorridor = createMetroCorridor(data.metroLines, data.metroStations);
  const buildingBuckets: THREE.BufferGeometry[][] = [[], [], [], [], []];
  const landmarkOsmIds = scene.userData.landmarkOsmIds as Set<number> | undefined;
  const landmarkColliders = (scene.userData.landmarkColliders as BuildingCollider[] | undefined) ?? [];
  // The full Dhaka payload can contain tens of thousands of footprints. Keep the
  // live mesh deterministic and geographically even; procedural tiles fill the gaps.
  for (const building of await selectSpatiallyEvenBuildings(data.buildings, isCancelled)) {
    if (building.points.length < 3 || landmarkOsmIds?.has(building.id)) continue;
    const xs = building.points.map(([x]) => x);
    const zs = building.points.map(([, z]) => z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const halfWidth = Math.max(2, (maxX - minX) / 2);
    const halfDepth = Math.max(2, (maxZ - minZ) / 2);
    if (
      inAirportClearance(centerX, centerZ, Math.max(halfWidth, halfDepth) + 10)
      || inDhakaPark(centerX, centerZ, -6)
      || landmarkColliders.some((collider) => (
        Math.abs(centerX - collider.x) < halfWidth + collider.halfWidth + 2
        && Math.abs(centerZ - collider.z) < halfDepth + collider.halfDepth + 2
      ))
      || footprintBlockedByGround(centerX, centerZ, halfWidth, halfDepth)
      || metroCorridor.blocksPolygon(building.points)
    ) {
      if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
      continue;
    }
    // Slight deterministic height jitter separates coplanar roofs where OSM
    // footprints touch or overlap at identical tagged heights.
    const height = Math.max(3, building.height + ((Math.abs(building.id) % 7) - 3) * 0.04);
    const geometry = new THREE.ExtrudeGeometry(polygonShape(building.points), {
      depth: height,
      bevelEnabled: false,
      curveSegments: 1,
    });
    geometry.rotateX(-Math.PI / 2);
    buildingBuckets[Math.abs(building.id) % buildingBuckets.length].push(geometry);
    if (height >= 8 && pointInPolygon(centerX - 3.2, centerZ, building.points)
      && pointInPolygon(centerX + 3.2, centerZ, building.points)) {
      roofs.push({ x: centerX, z: centerZ, top: height });
    }
    colliders.push({
      x: centerX,
      z: centerZ,
      halfWidth,
      halfDepth,
      top: height,
    });
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  // These five merged batches are the real Dhaka the player flies over, so they
  // carry the window lighting that makes the city legible after dark.
  const buildingMaterials = [0xd2ccc1, 0xc4beb4, 0xa39f97, 0xcbbfa8, 0x9a958c].map(
    (color) => applyNightWindows(new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.01 }), 0.54, true),
  );
  // Nearby procedural towers and landmarks provide local shadows. Keeping the
  // four citywide merged meshes out of the shadow pass avoids redrawing the
  // entire map into the large directional-light shadow camera every frame.
  for (let index = 0; index < buildingBuckets.length; index++) {
    await mergeIntoMeshBatches(verticalGroup, buildingBuckets[index], buildingMaterials[index], `OSM buildings ${index}`, isCancelled);
  }

  // Static 1-draw-call horizon canopy across Dhaka's 20 parks and major lake
  // shorelines so green landmarks stay visibly wooded beyond the 2,250 m
  // procedural tile streaming radius.
  const horizonRng = seededRandom(51_409);
  const horizonMatrix = new THREE.Matrix4();
  const horizonPos = new THREE.Vector3();
  const horizonQuat = new THREE.Quaternion();
  const horizonScale = new THREE.Vector3();
  const horizonPalette = [0x3a6633, 0x44713a, 0x4f7d3f, 0x5a8845].map((color) => new THREE.Color(color));
  const horizonKrishnachura = new THREE.Color(0xc84628);
  const horizonTransforms: THREE.Matrix4[] = [];
  const horizonColors: THREE.Color[] = [];
  for (const park of DHAKA_PARKS) {
    const count = clamp(Math.round((Math.PI * park.rx * park.rz) / 1_150), 14, park.wooded ? 260 : 72);
    for (let i = 0; i < count; i++) {
      const radial = Math.sqrt(horizonRng()) * 0.94;
      const angle = horizonRng() * Math.PI * 2;
      const lx = Math.cos(angle) * radial * (park.rx - 5);
      const lz = Math.sin(angle) * radial * (park.rz - 5);
      const wx = park.x + lx * park.fwdCos - lz * park.fwdSin;
      const wz = park.z + lx * park.fwdSin + lz * park.fwdCos;
      const r = 4.8 + horizonRng() * 3.0;
      if (inAirportClearance(wx, wz, 20) || metroCorridor.blocksCircle(wx, wz, r + 2)) continue;
      if (landmarkColliders.some((c) => Math.abs(wx - c.x) < c.halfWidth + r + 2 && Math.abs(wz - c.z) < c.halfDepth + r + 2)) continue;
      if (footprintBlockedByGround(wx, wz, 2.5, 2.5)) continue;
      horizonPos.set(wx, 6.2 + horizonRng() * 2.5, wz);
      horizonQuat.setFromEuler(new THREE.Euler((horizonRng() - 0.5) * 0.32, horizonRng() * Math.PI * 2, (horizonRng() - 0.5) * 0.32));
      horizonScale.set(r, r * 0.65, r);
      horizonTransforms.push(horizonMatrix.compose(horizonPos, horizonQuat, horizonScale).clone());
      horizonColors.push(
        horizonRng() < 0.015
          ? horizonKrishnachura.clone()
          : horizonPalette[Math.floor(horizonRng() * horizonPalette.length)].clone(),
      );
    }
  }
  const openWater = (x: number, z: number) => {
    if (!inWaterAreaOsm(x, z)) return false;
    const key = clearanceKey(Math.floor(x / clearanceCellSize), Math.floor(z / clearanceCellSize));
    for (const road of roadClearanceGrid.get(key) ?? []) {
      if (distanceToSegmentSquared(x, z, road.x1, road.z1, road.x2, road.z2) <= road.radius ** 2) return false;
    }
    return true;
  };

  // The 8 m canals kingfishers can patrol (openWater stays polygons only: the player's dive is
  // unchanged). Each drawn run is split where a road's clearance crosses it, as openWater is, so a
  // spot on a bridge is not over the canal, and cut into chains at wider gaps.
  const nearRoad = (x: number, z: number) => {
    const key = clearanceKey(Math.floor(x / clearanceCellSize), Math.floor(z / clearanceCellSize));
    for (const road of roadClearanceGrid.get(key) ?? []) {
      if (distanceToSegmentSquared(x, z, road.x1, road.z1, road.x2, road.z2) <= road.radius ** 2) return true;
    }
    return false;
  };
  const canalSeg: number[] = [];
  const canalChainStart: number[] = [];
  const canalChainOf: number[] = [];
  let chainFrom = 0;
  let chainLength = 0;
  let chainEndX = 0;
  let chainEndZ = 0;
  const closeCanalChain = () => {
    const runCount = canalSeg.length / 4;
    if (runCount > chainFrom && chainLength >= CANAL_MIN_CHAIN) {
      canalChainStart.push(chainFrom);
      for (let run = chainFrom; run < runCount; run++) canalChainOf.push(canalChainStart.length - 1);
    } else {
      canalSeg.length = chainFrom * 4;
    }
    chainFrom = canalSeg.length / 4;
    chainLength = 0;
  };
  const addCanalRun = (x1: number, z1: number, x2: number, z2: number) => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (length < 1) return;
    if (canalSeg.length / 4 > chainFrom && Math.hypot(x1 - chainEndX, z1 - chainEndZ) > CANAL_CHAIN_GAP) closeCanalChain();
    canalSeg.push(x1, z1, x2, z2);
    chainLength += length;
    chainEndX = x2;
    chainEndZ = z2;
  };
  for (const landRuns of canalLandRuns) {
    for (const [x1, z1, x2, z2] of landRuns) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / CANAL_ROAD_STEP));
      // Each stretch of clear samples between road clearances becomes a run.
      let from = -1;
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const clear = !nearRoad(x1 + dx * t, z1 + dz * t);
        if (clear && from < 0) from = step;
        if (from >= 0 && (!clear || step === steps)) {
          const to = clear ? step : step - 1;
          if (to > from) addCanalRun(x1 + dx * (from / steps), z1 + dz * (from / steps), x1 + dx * (to / steps), z1 + dz * (to / steps));
          from = -1;
        }
      }
    }
    // A chain never runs on into another waterway.
    closeCanalChain();
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  canalChainStart.push(canalChainOf.length);
  const canalRuns: CanalRuns = {
    seg: Float64Array.from(canalSeg),
    chainOf: Int32Array.from(canalChainOf),
    chainStart: Int32Array.from(canalChainStart),
  };

  let shoreHorizonCount = 0;
  for (const feature of data.water) {
    if (shoreHorizonCount >= 620) break;
    if (!feature.area || feature.points.length < 3 || polygonArea2D(feature.points) < 12_000) continue;
    for (let index = 0; index < feature.points.length && shoreHorizonCount < 620; index++) {
      const [x1, z1] = feature.points[index];
      const [x2, z2] = feature.points[(index + 1) % feature.points.length];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 24) continue;
      const nx = -(z2 - z1) / len;
      const nz = (x2 - x1) / len;
      for (let dist = 16; dist < len - 12 && shoreHorizonCount < 620; dist += 92) {
        const t = dist / len;
        const mx = x1 + (x2 - x1) * t;
        const mz = z1 + (z2 - z1) * t;
        const posW = inWaterAreaOsm(mx + nx * 8, mz + nz * 8);
        const negW = inWaterAreaOsm(mx - nx * 8, mz - nz * 8);
        if (posW === negW) continue;
        const side = posW ? -1 : 1;
        const wx = mx + nx * side * 8;
        const wz = mz + nz * side * 8;
        if (inAirportClearance(wx, wz, 20) || metroCorridor.blocksCircle(wx, wz, 8)) continue;
        const r = 4.4 + horizonRng() * 2.6;
        horizonPos.set(wx, 5.8 + horizonRng() * 2.0, wz);
        horizonQuat.setFromEuler(new THREE.Euler((horizonRng() - 0.5) * 0.32, horizonRng() * Math.PI * 2, (horizonRng() - 0.5) * 0.32));
        horizonScale.set(r, r * 0.65, r);
        horizonTransforms.push(horizonMatrix.compose(horizonPos, horizonQuat, horizonScale).clone());
        horizonColors.push(
          horizonRng() < 0.012
            ? horizonKrishnachura.clone()
            : horizonPalette[Math.floor(horizonRng() * horizonPalette.length)].clone(),
        );
        shoreHorizonCount++;
      }
    }
  }
  if (horizonTransforms.length > 0) {
    const horizonMesh = new THREE.InstancedMesh(
      createFoliageCrownGeometry(0),
      applyFoliageWind(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }), { horizon: true }),
      horizonTransforms.length,
    );
    horizonMesh.name = "OSM horizon Dhaka canopy";
    horizonTransforms.forEach((transform, index) => {
      horizonMesh.setMatrixAt(index, transform);
      horizonMesh.setColorAt(index, horizonColors[index]);
    });
    horizonMesh.instanceMatrix.needsUpdate = true;
    if (horizonMesh.instanceColor) horizonMesh.instanceColor.needsUpdate = true;
    horizonMesh.castShadow = false;
    horizonMesh.receiveShadow = true;
    horizonMesh.matrixAutoUpdate = false;
    verticalGroup.add(horizonMesh);
  }

  if (colliders.length === 0) {
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    scene.remove(root);
    return null;
  }
  const trafficSimulation = createTrafficSimulation(root, data.roads);
  const dispose = () => {
    trafficSimulation?.dispose();
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
    });
    scene.remove(root);
  };
  const reveal = (smooth = false) => {
    const fallbackTraffic = scene.userData.trafficSimulation as TrafficSimulation | null | undefined;
    fallbackTraffic?.dispose();
    scene.userData.trafficSimulation = trafficSimulation;
    if (!smooth) {
      if (data.roads.length > 0) {
        const roadFallback = scene.userData.proceduralRoadFallback as THREE.Group | undefined;
        if (roadFallback) roadFallback.visible = false;
      }
      const fallback = scene.userData.fallbackWorld as THREE.Group | undefined;
      if (fallback) fallback.visible = false;
    }
    root.visible = true;
  };
  return { colliders, roofs, openWater, canalRuns, shoreBanks, mapRoofs: waterAreaMaterial.mapRoofs, reveal, dispose, hasRoads: data.roads.length > 0 };
}
