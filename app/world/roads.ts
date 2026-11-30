import * as THREE from "three";
import { seededRandom } from "../lib/math";
import { createMainThreadYielder } from "../lib/scheduling";
import { clipSegmentOutsideAirport } from "./airfields";
import { freezeStaticTransforms } from "./freeze-transforms";
import { coordinatesToWorld, FLIGHT_EXTENT } from "./geo";
import { MeshBatchCells, mergeIntoMeshBatches } from "./mesh-batches";
import { groundRunsOfRoad } from "./transit-corridors";
import type { MapPoint, OsmMapData } from "./types";

/**
 * Drawn width of a non-area OSM waterway (0 = not drawn). The bundled map
 * carries no waterway tags, so total length stands in for them: Old Dhaka's
 * web of short, mostly covered drains is skipped, streams and khals draw
 * narrow, and only long lines (canals, river centrelines) keep 8 m.
 */
export function waterLineWidth(points: MapPoint[]) {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  }
  if (length < 400) return 0;
  return length < 1_500 ? 3 : 8;
}

export function proceduralFallbackRoads(): OsmMapData["roads"] {
  const roads: OsmMapData["roads"] = [];
  let id = -10_000;

  const corridor = (
    name: string,
    kind: string,
    coordinates: Array<[number, number]>,
  ) => {
    roads.push({
      id: id--,
      points: coordinates.map(([lat, lon]) => {
        const world = coordinatesToWorld(lat, lon);
        return [world.x, world.y] as MapPoint;
      }),
      kind,
      name,
    });
  };

  corridor("Airport Road", "trunk", [
    [23.861, 90.400], [23.843, 90.399], [23.821, 90.401], [23.793, 90.400],
    [23.779, 90.399], [23.765, 90.391], [23.758, 90.387], [23.738, 90.396],
    [23.728, 90.407], [23.713, 90.421],
  ]);
  corridor("Begum Rokeya Sarani", "primary", [
    [23.835, 90.367], [23.825, 90.367], [23.807, 90.369], [23.791, 90.374],
    [23.778, 90.380], [23.765, 90.385], [23.758, 90.388],
  ]);
  corridor("Mirpur Road", "primary", [
    [23.801, 90.354], [23.781, 90.354], [23.765, 90.359], [23.754, 90.370],
    [23.744, 90.382], [23.733, 90.385], [23.720, 90.389],
  ]);
  corridor("Pragati Sarani", "primary", [
    [23.823, 90.421], [23.803, 90.421], [23.783, 90.422], [23.772, 90.422],
    [23.760, 90.421], [23.750, 90.415], [23.741, 90.411],
  ]);
  corridor("Purbachal Expressway", "trunk", [
    [23.825, 90.414], [23.824, 90.430], [23.827, 90.448], [23.833, 90.469],
    [23.838, 90.491],
  ]);
  corridor("Motijheel Arterial", "primary", [
    [23.737, 90.396], [23.733, 90.407], [23.728, 90.416], [23.727, 90.422],
    [23.729, 90.437], [23.732, 90.456], [23.724, 90.481],
  ]);
  corridor("Dhaka–Chattogram Highway", "trunk", [
    [23.731, 90.407], [23.720, 90.422], [23.711, 90.435], [23.700, 90.451],
    [23.686, 90.468], [23.671, 90.488],
  ]);

  const spacing = 520;
  const localRandom = seededRandom(7_129);
  for (let baseZ = -FLIGHT_EXTENT.z; baseZ <= FLIGHT_EXTENT.z; baseZ += spacing) {
    const points: MapPoint[] = [];
    const phase = localRandom() * Math.PI * 2;
    for (let x = -FLIGHT_EXTENT.x; x <= FLIGHT_EXTENT.x; x += 720) {
      points.push([x, baseZ + Math.sin(x * 0.0012 + phase) * 46 + (localRandom() - 0.5) * 34]);
    }
    roads.push({
      id: id--,
      points,
      kind: "residential",
      name: null,
    });
  }
  for (let baseX = -FLIGHT_EXTENT.x; baseX <= FLIGHT_EXTENT.x; baseX += spacing) {
    const points: MapPoint[] = [];
    const phase = localRandom() * Math.PI * 2;
    for (let z = -FLIGHT_EXTENT.z; z <= FLIGHT_EXTENT.z; z += 720) {
      points.push([baseX + Math.sin(z * 0.00115 + phase) * 42 + (localRandom() - 0.5) * 32, z]);
    }
    roads.push({ id: id--, points, kind: "residential", name: null });
  }
  return roads;
}

export async function addRoadNetworkMeshes(
  parent: THREE.Object3D | MeshBatchCells,
  roads: OsmMapData["roads"],
  name: string,
  isCancelled: () => boolean,
  scene?: THREE.Scene,
  useAlphaHash = false,
) {
  const majorRoads = new Set(["motorway", "trunk", "primary", "secondary"]);
  const localRoads = new Set(["tertiary", "residential", "unclassified", "service"]);
  const shoulders: THREE.BufferGeometry[] = [];
  const surfaces: THREE.BufferGeometry[][] = [[], [], []];
  const centerLines: THREE.BufferGeometry[] = [];
  const edgeLines: THREE.BufferGeometry[] = [];
  // Tens of thousands of strips: give the frame loop the thread back between
  // roads instead of building them all in one long task.
  const yieldIfNeeded = createMainThreadYielder();

  // Roads are only ever seen from above, so each strip is its top face alone:
  // two triangles where a box would spend twelve on sides and an underside
  // nobody can see. `y` and `height` still describe the box it stands in for,
  // so every deck keeps the elevation it had.
  const segmentStrip = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    width: number,
    height: number,
    y: number,
    lateralOffset = 0,
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 1) return null;
    const normalX = -dz / length;
    const normalZ = dx / length;
    const geometry = new THREE.PlaneGeometry(length + 0.8, width);
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(-Math.atan2(dz, dx));
    geometry.translate(
      (x1 + x2) / 2 + normalX * lateralOffset,
      y + height / 2,
      (z1 + z2) / 2 + normalZ * lateralOffset,
    );
    return geometry;
  };

  for (const road of roads) {
    // Flyover and viaduct ways are drawn as decks by buildElevatedRoads.
    // A way that runs on beyond a bridge keeps the part that is on the ground.
    const groundRuns = groundRunsOfRoad(road);
    if (groundRuns.length === 0) continue;
    const bucket = majorRoads.has(road.kind) ? 0 : localRoads.has(road.kind) ? 1 : 2;
    const width = bucket === 0 ? (road.kind === "motorway" || road.kind === "trunk" ? 17 : 14) : bucket === 1 ? 7.5 : 4.2;
    // Separate road classes vertically and with per-layer polygonOffset so
    // shoulders, asphalt tiers, and markings never z-fight at distance or at
    // junctions. A tiny deterministic per-road and per-segment stagger also
    // separates same-class crossings and consecutive segment overlaps.
    const roadJitter = ((Math.abs(road.id) % 7) - 3) * 0.004;
    const surfaceY = (bucket === 0 ? 1.07 : bucket === 1 ? 0.93 : 0.79) + roadJitter;
    const shoulderY = 0.7 + roadJitter * 0.5;
    const shoulderWidth = width + (bucket === 0 ? 5.5 : 2.4);
    const airportPad = shoulderWidth / 2 + 1;
    for (const runPoints of groundRuns) for (let index = 1; index < runPoints.length; index++) {
      const [rawX1, rawZ1] = runPoints[index - 1];
      const [rawX2, rawZ2] = runPoints[index];
      const segStep = (index & 1) * 0.002;
      for (const [x1, z1, x2, z2] of clipSegmentOutsideAirport(rawX1, rawZ1, rawX2, rawZ2, airportPad)) {
        const surface = segmentStrip(x1, z1, x2, z2, width, 0.34, surfaceY + segStep);
        if (!surface) continue;
        surfaces[bucket].push(surface);
        const shoulder = segmentStrip(x1, z1, x2, z2, shoulderWidth, 0.24, shoulderY + segStep);
        if (shoulder) shoulders.push(shoulder);
        if (bucket === 0) {
          const center = segmentStrip(x1, z1, x2, z2, 0.58, 0.09, 1.335 + roadJitter * 0.5 + segStep);
          if (center) centerLines.push(center);
          const edgeOffset = width / 2 - 0.85;
          const leftEdge = segmentStrip(x1, z1, x2, z2, 0.32, 0.075, 1.29 + roadJitter * 0.5 + segStep, -edgeOffset);
          const rightEdge = segmentStrip(x1, z1, x2, z2, 0.32, 0.075, 1.29 + roadJitter * 0.5 + segStep, edgeOffset);
          if (leftEdge) edgeLines.push(leftEdge);
          if (rightEdge) edgeLines.push(rightEdge);
        }
      }
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }

  // Strictly ordered polygonOffset keeps shoulders, road classes, and markings
  // cleanly layered even from kilometres away at grazing angles.
  await mergeIntoMeshBatches(
    parent,
    shoulders,
    new THREE.MeshStandardMaterial({
      color: 0x9c978e,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      alphaHash: useAlphaHash,
    }),
    `${name} shoulders`,
    isCancelled,
  );
  const roadMaterials = [
    // Sun-bleached concrete and worn bitumen: mid grey, lighter than the
    // shadowed ground between buildings.
    { color: 0x6b6b6a, offset: -4 },
    { color: 0x74726f, offset: -3 },
    { color: 0x7c7973, offset: -2 },
  ].map(({ color, offset }) => new THREE.MeshStandardMaterial({
    color,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: offset,
    polygonOffsetUnits: offset,
    alphaHash: useAlphaHash,
  }));
  for (let index = 0; index < surfaces.length; index++) {
    await mergeIntoMeshBatches(parent, surfaces[index], roadMaterials[index], `${name} roads ${index}`, isCancelled);
  }
  // Road markings are the only continuous line work in the city, so lifting them
  // at night traces every corridor from the air the way real street lighting does.
  const centerLineMaterial = new THREE.MeshStandardMaterial({
    color: 0xe0bd62,
    roughness: 0.86,
    emissive: 0xffb347,
    emissiveIntensity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
    alphaHash: useAlphaHash,
  });
  centerLineMaterial.userData.nightGlowIntensity = 0.92;
  const edgeLineMaterial = new THREE.MeshStandardMaterial({
    color: 0xe5deca,
    roughness: 0.9,
    emissive: 0xfff0c8,
    emissiveIntensity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
    alphaHash: useAlphaHash,
  });
  edgeLineMaterial.userData.nightGlowIntensity = 0.58;
  if (scene) {
    const nightGlowMaterials = (scene.userData.nightGlowMaterials as THREE.MeshStandardMaterial[] | undefined) ?? [];
    if (!scene.userData.nightGlowMaterials) scene.userData.nightGlowMaterials = nightGlowMaterials;
    nightGlowMaterials.push(centerLineMaterial, edgeLineMaterial);
  }
  await mergeIntoMeshBatches(
    parent,
    centerLines,
    centerLineMaterial,
    `${name} center lines`,
    isCancelled,
  );
  await mergeIntoMeshBatches(
    parent,
    edgeLines,
    edgeLineMaterial,
    `${name} edge lines`,
    isCancelled,
  );
  // Every caller builds the network into a static world group at the origin.
  freezeStaticTransforms(parent instanceof MeshBatchCells ? parent.parent : parent);
}
