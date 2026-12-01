import * as THREE from "three";
import { ELEVATED_ROAD_GROUND } from "./elevated-roads";
import { clamp, seededRandom } from "../lib/math";
import { elevatedRoadLayouts, longestGroundRun, trafficRoadLength } from "./transit-corridors";
import type { MapPoint, OsmMapData } from "./types";

export type TrafficSimulation = {
  update: (dt: number, frameMs: number) => void;
  /** Where the viewer is, so a share of the vehicles can keep to roads nearby. */
  follow: (anchor: THREE.Vector3) => void;
  dispose: () => void;
  readonly vehicleCount: number;
  readonly tickHz: number;
};
type TrafficVehicle = {
  route: MapPoint[];
  /** Height of the vehicle's centre at each route point (elevated decks), or null on the ground. */
  routeY: number[] | null;
  /** Index into the elevated routes (one-way decks run on into the next chain), or -1. */
  elevatedRoute: number;
  /** Joined a two-way bridge from a ramp: leaves at the bridge's next end. */
  visitor?: boolean;
  segmentIndex: number;
  segmentProgress: number;
  direction: 1 | -1;
  laneOffset: number;
  sizeScale: number;
  speed: number;
  baseSpeed: number;
  phase: number;
  position: THREE.Vector3;
  previousPosition: THREE.Vector3;
  heading: number;
  previousHeading: number;
};
const TRAFFIC_ROUTE_SAMPLE_RATIO = 0.5;
const TRAFFIC_ROUTE_BUDGET = 480;
const TRAFFIC_MAX_VEHICLES = 1_800;
const TRAFFIC_MIN_VEHICLES = 40;
// Sparse ambient density: roughly one vehicle per this many metres of major road
// (local streets count at a quarter rate). Raise it for lighter traffic, lower for denser.
const TRAFFIC_METERS_PER_VEHICLE = 110;
// Fraction of vehicles routed onto major roads (highway/primary/secondary).
const TRAFFIC_MAJOR_SHARE = 0.75;
const TRAFFIC_BASE_TICK_HZ = 10;
const TRAFFIC_THROTTLED_TICK_HZ = 5;
const TRAFFIC_LONG_FRAME_MS = 34;
const TRAFFIC_MAX_CATCH_UP_STEPS = 2;
// Flyover and expressway decks: one vehicle per this many metres of deck, up
// to the cap, on top of the ground traffic.
const TRAFFIC_ELEVATED_METERS_PER_VEHICLE = 90;
const TRAFFIC_ELEVATED_MAX_VEHICLES = 320;
const TRAFFIC_GROUND_Y = 2.25;
// Cabin centre above the body centre, in vehicle units (scaled with the vehicle).
const TRAFFIC_CABIN_LIFT = 1.12;
// Floats per vehicle in the shared pose buffer: the pose at the previous tick
// (x, y, z, heading), the pose at the latest tick (x, y, z, heading, the
// heading unwrapped onto the shortest arc from the previous one) and the size
// scale.
const TRAFFIC_POSE_STRIDE = 9;

// The vehicle transform renderVehicles used to compose on the CPU every frame,
// rebuilt per vertex from the two tick poses: position blended linearly,
// heading blended along the arc the CPU already unwrapped, then
// translate(position + lift·scale up) · rotateY(−heading) · scale. The same
// rotation turns the normal (a uniform scale only changes its length, which
// three normalises away), and instanceMatrix stays identity, so three's own
// instancing, lighting and fog chunks run on unchanged. The depth materials
// are not patched: neither mesh casts or receives shadows.
const TRAFFIC_VERTEX_PARS = /* glsl */ `
attribute vec4 trafficFrom;
attribute vec4 trafficTo;
attribute float trafficScale;
uniform float trafficBlend;
uniform float trafficLift;
`;
const TRAFFIC_BEGINNORMAL_VERTEX = /* glsl */ `
#include <beginnormal_vertex>
float trafficAngle = -( trafficFrom.w + ( trafficTo.w - trafficFrom.w ) * trafficBlend );
float trafficCos = cos( trafficAngle );
float trafficSin = sin( trafficAngle );
// Matrix4.makeRotationY, column by column.
mat3 trafficRotation = mat3( trafficCos, 0.0, -trafficSin, 0.0, 1.0, 0.0, trafficSin, 0.0, trafficCos );
objectNormal = trafficRotation * objectNormal;
`;
const TRAFFIC_BEGIN_VERTEX = /* glsl */ `
#include <begin_vertex>
vec3 trafficPosition = trafficFrom.xyz + ( trafficTo.xyz - trafficFrom.xyz ) * trafficBlend;
trafficPosition.y += trafficLift * trafficScale;
transformed = trafficRotation * ( transformed * trafficScale ) + trafficPosition;
`;

function selectTrafficRoads(roads: OsmMapData["roads"]) {
  const majorKinds = new Set(["motorway", "trunk", "primary", "secondary"]);
  const localKinds = new Set(["tertiary", "residential", "unclassified", "service"]);
  const candidates = roads.flatMap((road, index) => {
    // Ways rebuilt as elevated decks carry no ground-level traffic.
    const ground = longestGroundRun(road);
    if (!ground) return [];
    const points = ground.filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z));
    if ((!majorKinds.has(road.kind) && !localKinds.has(road.kind)) || points.length < 2) return [];
    const length = trafficRoadLength(points);
    if (length < 70) return [];
    const hash = Math.imul(road.id || index + 1, 2_654_435_761) >>> 0;
    const sample = hash / 4_294_967_295;
    const major = majorKinds.has(road.kind);
    // Keep every major road; thin the far denser local grid by hash sampling.
    if (!major && roads.length > 4 && sample > TRAFFIC_ROUTE_SAMPLE_RATIO) return [];
    // Mirror the rendered surface widths from addRoadNetworkMeshes so vehicles sit in lanes.
    const width = major ? (road.kind === "motorway" || road.kind === "trunk" ? 17 : 14) : 7.5;
    const center = points[Math.floor(points.length / 2)];
    // Major roads (offset 0) sort ahead of locals (offset 1); the hash shuffles within each tier.
    const score = (major ? 0 : 1) + sample;
    return [{ ...road, points, major, length, width, score, cell: `${Math.floor(center[0] / 1_200)}:${Math.floor(center[1] / 1_200)}` }];
  });

  candidates.sort((a, b) => a.score - b.score);
  const selected: typeof candidates = [];
  const selectedIds = new Set<number>();
  const occupiedCells = new Set<string>();
  for (const road of candidates) {
    if (occupiedCells.has(road.cell)) continue;
    selected.push(road);
    selectedIds.add(road.id);
    occupiedCells.add(road.cell);
    if (selected.length >= TRAFFIC_ROUTE_BUDGET) return selected;
  }
  for (const road of candidates) {
    if (selectedIds.has(road.id)) continue;
    selected.push(road);
    if (selected.length >= TRAFFIC_ROUTE_BUDGET) break;
  }
  return selected;
}

type ElevatedTrafficRoute = {
  points: MapPoint[];
  ys: number[];
  length: number;
  /** Two-way decks (the river bridges) turn round at their ends like streets. */
  oneWay: boolean;
  /** Lane centres, metres to the right of the direction of travel. */
  laneOffsets: number[];
  /**
   * Where a one-way chain runs on: the route, segment and distance into it,
   * and which way along that route's points to drive (a ramp can join a
   * two-way bridge against the order its points are stored in).
   */
  successors: Array<{ route: number; index: number; progress: number; direction: 1 | -1 }>;
  /** Largest vehicle scale whose width fits between neighbouring lanes. */
  maxScale: number;
};

/**
 * The decks of world/elevated-roads.ts as traffic routes: one per chain, with
 * the deck height at every cross-section. Chains are drawn in the direction
 * of travel, so on one-way decks a vehicle that reaches the end of a ramp or
 * carriageway runs on into the deck it joins.
 */
function elevatedTrafficRoutes(): ElevatedTrafficRoute[] {
  const chains = elevatedRoadLayouts().flatMap(({ chains: roadChains }) => roadChains
    .filter((chain) => !chain.atGrade && chain.rings.length >= 2)
    .map((chain) => ({ chain })));
  const routes: ElevatedTrafficRoute[] = chains.map(({ chain }) => {
    const oneWay = !chain.twoWay;
    // Lane centres across the deck, inside the parapets, for a ~3 m vehicle.
    // A two-way deck keeps each direction to its left half, as Dhaka drives.
    const usable = Math.max(0, chain.half - 0.45 - 1.7);
    const lanes = Math.max(1, chain.lanes);
    const laneOffsets = oneWay
      ? Array.from({ length: lanes }, (_, lane) => (lanes === 1 ? 0 : -usable + (2 * usable * lane) / (lanes - 1)))
      : [-Math.max(1.6, usable * 0.6)];
    // Vehicles are 3 m wide at scale 1: on a narrow two-lane ramp (lane
    // centres 2.2 m apart on Moghbazar) they are drawn smaller so neighbours
    // never overlap when one passes the other.
    const laneSpacing = laneOffsets.length > 1 ? Math.abs(laneOffsets[1] - laneOffsets[0]) : Infinity;
    const maxScale = Math.min(1.25, (laneSpacing - 0.15) / 3);
    return {
      points: chain.rings.map((ring) => [ring.x, ring.z] as MapPoint),
      ys: chain.rings.map((ring) => ring.top + chain.lift + (TRAFFIC_GROUND_Y - ELEVATED_ROAD_GROUND)),
      length: chain.length,
      oneWay,
      laneOffsets,
      successors: [],
      maxScale,
    };
  });
  chains.forEach(({ chain }, index) => {
    if (!routes[index].oneWay) return;
    const end = chain.rings[chain.rings.length - 1];
    const before = chain.rings[chain.rings.length - 2];
    chains.forEach(({ chain: other }, otherIndex) => {
      if (otherIndex === index) return;
      const near = other.nearest(end.x, end.z);
      if (near.distance > Math.max(3, other.half) || Math.abs(other.at(near.s).top - end.top) > 1.5) return;
      // Enter at the merge point itself: the segment that contains it and
      // the distance into that segment.
      const next = other.rings.findIndex((ring) => ring.s > near.s);
      if (next <= 0) return;
      const a = other.rings[next - 1];
      const b = other.rings[next];
      const along = near.s - a.s;
      // Drive the way the ramp is heading. Against the stored order a vehicle
      // starts from the segment's far end and counts its progress from there.
      const forward = (b.x - a.x) * (end.x - before.x) + (b.z - a.z) * (end.z - before.z) >= 0;
      // A one-way deck is only ever joined in its own direction.
      if (!forward && routes[otherIndex].oneWay) return;
      routes[index].successors.push(forward
        ? { route: otherIndex, index: next - 1, progress: along, direction: 1 }
        : { route: otherIndex, index: next, progress: Math.max(0, b.s - a.s - along), direction: -1 });
    });
  });
  return routes;
}

export function createTrafficSimulation(
  parent: THREE.Object3D,
  roads: OsmMapData["roads"],
  maxVehicles = TRAFFIC_MAX_VEHICLES,
): TrafficSimulation | null {
  const routes = selectTrafficRoads(roads);
  if (routes.length === 0) return null;

  const random = seededRandom(9_047);
  const majorRoutes = routes.filter((route) => route.major);
  const localRoutes = routes.filter((route) => !route.major);
  const majorLength = majorRoutes.reduce((sum, route) => sum + route.length, 0);
  const localLength = localRoutes.reduce((sum, route) => sum + route.length, 0);
  // Density scales with total road length, weighted toward major roads.
  const densityTarget = Math.round((majorLength + localLength * 0.25) / TRAFFIC_METERS_PER_VEHICLE);
  const vehicleTotal = routes.length <= 4
    ? maxVehicles
    : clamp(densityTarget, TRAFFIC_MIN_VEHICLES, maxVehicles);
  // Route most vehicles onto major roads so highways feel busier than side streets.
  const majorVehicleCount = majorRoutes.length === 0
    ? 0
    : localRoutes.length === 0
      ? vehicleTotal
      : Math.round(vehicleTotal * TRAFFIC_MAJOR_SHARE);
  const elevatedRoutes = elevatedTrafficRoutes();
  // A vehicle whose ramp lands on the street starts again at the head of a
  // one-way deck (never on a two-way bridge, which would collect them).
  const respawnRoutes = elevatedRoutes.flatMap((route, index) => (route.oneWay ? [index] : []));
  const elevatedLength = elevatedRoutes.reduce((sum, route) => sum + route.length, 0);
  const elevatedTotal = Math.min(TRAFFIC_ELEVATED_MAX_VEHICLES, Math.round(elevatedLength / TRAFFIC_ELEVATED_METERS_PER_VEHICLE));
  const groundTotal = vehicleTotal;
  const instanceTotal = groundTotal + elevatedTotal;
  const routeForIndex = (index: number) => {
    if (index < majorVehicleCount && majorRoutes.length > 0) return majorRoutes[index % majorRoutes.length];
    const pool = localRoutes.length > 0 ? localRoutes : majorRoutes;
    return pool.length > 0 ? pool[index % pool.length] : routes[index % routes.length];
  };
  const trafficRoot = new THREE.Group();
  trafficRoot.name = "Sampled real-time traffic";
  parent.add(trafficRoot);

  const bodyGeometry = new THREE.BoxGeometry(6.2, 1.55, 3);
  const cabinGeometry = new THREE.BoxGeometry(3.15, 1.15, 2.55);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.18 });
  const cabinMaterial = new THREE.MeshStandardMaterial({ color: 0x6f898b, roughness: 0.23, metalness: 0.16 });
  // Vehicles move only on simulation ticks, so the GPU gets their poses only
  // then: one buffer, shared by both geometries so a single upload serves
  // bodies and cabins. Between ticks the frames only move `blend.value`.
  const poses = new Float32Array(instanceTotal * TRAFFIC_POSE_STRIDE);
  const poseBuffer = new THREE.InstancedInterleavedBuffer(poses, TRAFFIC_POSE_STRIDE, 1);
  poseBuffer.setUsage(THREE.DynamicDrawUsage);
  const poseAttributes = {
    trafficFrom: new THREE.InterleavedBufferAttribute(poseBuffer, 4, 0),
    trafficTo: new THREE.InterleavedBufferAttribute(poseBuffer, 4, 4),
    trafficScale: new THREE.InterleavedBufferAttribute(poseBuffer, 1, 8),
  };
  for (const [name, attribute] of Object.entries(poseAttributes)) {
    bodyGeometry.setAttribute(name, attribute);
    cabinGeometry.setAttribute(name, attribute);
  }
  // Shared by both materials (and each simulation has its own: the lakeside
  // fallback and the mapped city keep separate clocks).
  const blend = { value: 1 };
  const placeOnGpu = (material: THREE.MeshStandardMaterial, lift: number) => {
    const liftUniform = { value: lift };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.trafficBlend = blend;
      shader.uniforms.trafficLift = liftUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${TRAFFIC_VERTEX_PARS}`)
        .replace("#include <beginnormal_vertex>", TRAFFIC_BEGINNORMAL_VERTEX)
        .replace("#include <begin_vertex>", TRAFFIC_BEGIN_VERTEX);
    };
    // The lift is a uniform, so bodies and cabins compile the same source.
    material.customProgramCacheKey = () => "bev-traffic-poses-v1";
  };
  placeOnGpu(bodyMaterial, 0);
  placeOnGpu(cabinMaterial, TRAFFIC_CABIN_LIFT);
  // instanceMatrix keeps the identity the constructor wrote and is never
  // re-uploaded: the shader places every vertex. That also leaves nothing
  // to cull by, so culling stays off.
  const bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, instanceTotal);
  const cabins = new THREE.InstancedMesh(cabinGeometry, cabinMaterial, instanceTotal);
  bodies.name = "Traffic vehicle bodies";
  cabins.name = "Traffic vehicle cabins";
  bodies.frustumCulled = false;
  cabins.frustumCulled = false;
  trafficRoot.add(bodies, cabins);

  const palette = [0xe0b653, 0xb54f46, 0x4e7380, 0xd8d2ba, 0x45604f, 0xc8c5b7, 0x8d5d72];
  const vehicles: TrafficVehicle[] = [];
  for (let index = 0; index < vehicleTotal; index++) {
    const road = routeForIndex(index);
    const direction: 1 | -1 = random() > 0.5 ? 1 : -1;
    const segmentIndex = direction === 1
      ? Math.floor(random() * (road.points.length - 1))
      : 1 + Math.floor(random() * (road.points.length - 1));
    const nextIndex = segmentIndex + direction;
    const start = road.points[segmentIndex];
    const end = road.points[nextIndex];
    const segmentLength = Math.max(1, Math.hypot(end[0] - start[0], end[1] - start[1]));
    const segmentProgress = random() * segmentLength;
    const ratio = segmentProgress / segmentLength;
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const heading = Math.atan2(dz, dx);
    // Sit opposing lanes to each side of the centerline, spaced by the rendered road width.
    const laneOffset = road.width * 0.24 + random() * 0.6;
    const sizeScale = 0.85 + random() * 0.4;
    const position = new THREE.Vector3(
      THREE.MathUtils.lerp(start[0], end[0], ratio) - Math.sin(heading) * laneOffset * direction,
      TRAFFIC_GROUND_Y,
      THREE.MathUtils.lerp(start[1], end[1], ratio) + Math.cos(heading) * laneOffset * direction,
    );
    const major = ["motorway", "trunk", "primary", "secondary"].includes(road.kind);
    const baseSpeed = major ? 11 + random() * 8 : 6 + random() * 6;
    vehicles.push({
      route: road.points,
      routeY: null,
      elevatedRoute: -1,
      segmentIndex,
      segmentProgress,
      direction,
      laneOffset,
      sizeScale,
      speed: baseSpeed,
      baseSpeed,
      phase: random() * Math.PI * 2,
      position,
      previousPosition: position.clone(),
      heading,
      previousHeading: heading,
    });
    bodies.setColorAt(elevatedTotal + index, new THREE.Color(palette[index % palette.length]));
  }
  // Deck traffic, spread along the chains by length. It goes at the front of
  // the instance list so it is drawn from the first frame (the street traffic
  // fades in over the first seconds) and never roams.
  const deckVehicles: TrafficVehicle[] = [];
  const routeAtDistance = (distance: number) => {
    for (const [index, route] of elevatedRoutes.entries()) {
      if (distance < route.length) return { index, route, along: distance };
      distance -= route.length;
    }
    return { index: 0, route: elevatedRoutes[0], along: 0 };
  };
  for (let index = 0; index < elevatedTotal; index++) {
    const { index: routeIndex, route, along } = routeAtDistance(((index + random() * 0.8) / elevatedTotal) * elevatedLength);
    let segmentIndex = 0;
    let travelled = 0;
    while (segmentIndex < route.points.length - 2) {
      const step = Math.hypot(route.points[segmentIndex + 1][0] - route.points[segmentIndex][0], route.points[segmentIndex + 1][1] - route.points[segmentIndex][1]);
      if (travelled + step > along) break;
      travelled += step;
      segmentIndex++;
    }
    const direction: 1 | -1 = route.oneWay || random() > 0.5 ? 1 : -1;
    if (direction === -1) segmentIndex++;
    const baseSpeed = 12 + random() * 8;
    const position = new THREE.Vector3();
    const vehicle: TrafficVehicle = {
      route: route.points,
      routeY: route.ys,
      elevatedRoute: routeIndex,
      segmentIndex,
      segmentProgress: 0,
      direction,
      laneOffset: route.laneOffsets[Math.floor(random() * route.laneOffsets.length)],
      sizeScale: Math.min(route.maxScale, 0.85 + random() * 0.4),
      speed: baseSpeed,
      baseSpeed,
      phase: random() * Math.PI * 2,
      position,
      previousPosition: position.clone(),
      heading: 0,
      previousHeading: 0,
    };
    deckVehicles.push(vehicle);
    bodies.setColorAt(index, new THREE.Color(palette[(index * 3 + 1) % palette.length]));
  }
  vehicles.unshift(...deckVehicles);
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;

  let simulationTime = 0;
  let accumulator = 0;
  let overloadCooldown = 0;
  let currentTickHz = TRAFFIC_BASE_TICK_HZ;
  let visibleVehicles = elevatedTotal + Math.min(vehicleTotal, Math.max(8, Math.floor(vehicleTotal * 0.18)));

  // Put a deck vehicle onto an elevated route at a given point.
  const enterRoute = (vehicle: TrafficVehicle, next: { route: number; index: number; progress: number; direction: 1 | -1 }, visitor: boolean) => {
    const route = elevatedRoutes[next.route];
    vehicle.elevatedRoute = next.route;
    vehicle.route = route.points;
    vehicle.routeY = route.ys;
    vehicle.direction = next.direction;
    vehicle.segmentIndex = Math.max(0, Math.min(next.index, route.points.length - 1));
    vehicle.segmentProgress = next.progress;
    vehicle.visitor = visitor;
    vehicle.sizeScale = Math.min(vehicle.sizeScale, route.maxScale);
    if (!route.laneOffsets.includes(vehicle.laneOffset)) vehicle.laneOffset = route.laneOffsets[Math.floor(random() * route.laneOffsets.length)];
  };
  // A ramp that lands on the street, or a visitor reaching a bridge end,
  // starts again at the head of a one-way deck (never on a two-way bridge,
  // which would collect them).
  const respawnOnDeck = (vehicle: TrafficVehicle) => {
    enterRoute(vehicle, { route: respawnRoutes[Math.floor(random() * respawnRoutes.length)], index: 0, progress: 0, direction: 1 }, false);
  };
  const stepVehicle = (vehicle: TrafficVehicle, step: number) => {
    vehicle.previousPosition.copy(vehicle.position);
    vehicle.previousHeading = vehicle.heading;
    const flow = 0.82 + Math.sin(simulationTime * 0.42 + vehicle.phase) * 0.18;
    vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, vehicle.baseSpeed * flow, 1 - Math.exp(-1.2 * step));
    let remaining = vehicle.speed * step;
    let guard = 0;
    let jumped = false;
    // At the end of its route a vehicle turns round, unless it is on a deck:
    // a one-way deck runs on into the deck it joins (or, landing on the
    // street, sends it back to a deck start), and a ramp's visitor to a
    // two-way bridge leaves at the bridge end.
    const nextAfterEnd = () => {
      let nextIndex = vehicle.segmentIndex + vehicle.direction;
      if (nextIndex >= 0 && nextIndex < vehicle.route.length) return nextIndex;
      const current = vehicle.elevatedRoute >= 0 ? elevatedRoutes[vehicle.elevatedRoute] : null;
      if (current?.oneWay && current.successors.length > 0) {
        const next = current.successors[Math.floor(random() * current.successors.length)];
        enterRoute(vehicle, next, !elevatedRoutes[next.route].oneWay);
      } else if (current?.oneWay || (current && vehicle.visitor)) {
        respawnOnDeck(vehicle);
        jumped = true;
      }
      nextIndex = vehicle.segmentIndex + vehicle.direction;
      if (nextIndex < 0 || nextIndex >= vehicle.route.length) {
        vehicle.direction = vehicle.direction === 1 ? -1 : 1;
        nextIndex = vehicle.segmentIndex + vehicle.direction;
        vehicle.segmentProgress = 0;
      }
      return nextIndex;
    };
    while (remaining > 0 && guard++ < 8) {
      const nextIndex = nextAfterEnd();
      const start = vehicle.route[vehicle.segmentIndex];
      const end = vehicle.route[nextIndex];
      const dx = end[0] - start[0];
      const dz = end[1] - start[1];
      const segmentLength = Math.max(0.01, Math.hypot(dx, dz));
      const available = segmentLength - vehicle.segmentProgress;
      if (remaining < available) {
        vehicle.segmentProgress += remaining;
        remaining = 0;
      } else {
        remaining -= available;
        vehicle.segmentIndex = nextIndex;
        vehicle.segmentProgress = 0;
      }
    }
    const nextIndex = nextAfterEnd();
    const start = vehicle.route[vehicle.segmentIndex];
    const end = vehicle.route[nextIndex];
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const segmentLength = Math.max(0.01, Math.hypot(dx, dz));
    const ratio = clamp(vehicle.segmentProgress / segmentLength, 0, 1);
    vehicle.heading = Math.atan2(dz, dx);
    // The heading already turns with the direction of travel, so deck lanes
    // (measured from it) are not flipped again; street lanes keep their sign.
    const side = vehicle.routeY ? vehicle.laneOffset : vehicle.laneOffset * vehicle.direction;
    vehicle.position.set(
      THREE.MathUtils.lerp(start[0], end[0], ratio) - Math.sin(vehicle.heading) * side,
      vehicle.routeY ? THREE.MathUtils.lerp(vehicle.routeY[vehicle.segmentIndex], vehicle.routeY[nextIndex], ratio) : TRAFFIC_GROUND_Y,
      THREE.MathUtils.lerp(start[1], end[1], ratio) + Math.cos(vehicle.heading) * side,
    );
    // No streak across the city when a vehicle is sent back to a deck start.
    if (jumped) {
      vehicle.previousPosition.copy(vehicle.position);
      vehicle.previousHeading = vehicle.heading;
    }
  };

  // After a tick (vehicle state changes nowhere else): hand the GPU both tick
  // poses of every vehicle in view. A vehicle snapped to a new place (a deck
  // respawn, a roaming recall) has its previous pose set equal to its current
  // one, so every blend draws it there, never part-way across the map.
  const uploadPoses = () => {
    // Only the simulation clock grows the count, so it is settled per tick.
    visibleVehicles = Math.min(instanceTotal, Math.max(visibleVehicles, elevatedTotal + Math.floor(12 + simulationTime * 120)));
    bodies.count = visibleVehicles;
    cabins.count = visibleVehicles;
    for (let index = 0; index < visibleVehicles; index++) {
      const vehicle = vehicles[index];
      // The turn goes the short way round; unwrapping it here leaves the
      // shader a plain blend, exactly previousHeading + headingDelta · blend.
      const headingDelta = Math.atan2(
        Math.sin(vehicle.heading - vehicle.previousHeading),
        Math.cos(vehicle.heading - vehicle.previousHeading),
      );
      const offset = index * TRAFFIC_POSE_STRIDE;
      poses[offset] = vehicle.previousPosition.x;
      poses[offset + 1] = vehicle.previousPosition.y;
      poses[offset + 2] = vehicle.previousPosition.z;
      poses[offset + 3] = vehicle.previousHeading;
      poses[offset + 4] = vehicle.position.x;
      poses[offset + 5] = vehicle.position.y;
      poses[offset + 6] = vehicle.position.z;
      poses[offset + 7] = vehicle.previousHeading + headingDelta;
      // Joining a narrower deck can shrink a vehicle (enterRoute).
      poses[offset + 8] = vehicle.sizeScale;
    }
    poseBuffer.clearUpdateRanges();
    poseBuffer.addUpdateRange(0, visibleVehicles * TRAFFIC_POSE_STRIDE);
    poseBuffer.needsUpdate = true;
  };

  // A city-wide spread leaves only a handful of vehicles in view, so every
  // third one roams: once it is far behind the haze it is put back on a major
  // road near the viewer (never close enough to be seen appearing). The
  // instance count and draw calls stay what they were.
  const majorKindSet = new Set(["motorway", "trunk", "primary", "secondary"]);
  const localRoads = roads.flatMap((road) => {
    const points = (longestGroundRun(road) ?? []).filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z));
    if (!majorKindSet.has(road.kind) || points.length < 2) return [];
    const middle = points[Math.floor(points.length / 2)];
    return [{ points, x: middle[0], z: middle[1], width: road.kind === "motorway" || road.kind === "trunk" ? 17 : 14 }];
  });
  const ROAM_RADIUS = 1_700;
  const ROAM_MIN_SPAWN = 520;
  let anchorX = Number.NaN;
  let anchorZ = Number.NaN;
  let nearbyX = Infinity;
  let nearbyZ = Infinity;
  let nearbyRoads: typeof localRoads = [];
  let roamCursor = 0;
  const recallRoamingVehicles = () => {
    if (!Number.isFinite(anchorX) || localRoads.length === 0) return;
    if (Math.hypot(anchorX - nearbyX, anchorZ - nearbyZ) > 350) {
      nearbyX = anchorX;
      nearbyZ = anchorZ;
      nearbyRoads = localRoads.filter((road) => Math.hypot(road.x - anchorX, road.z - anchorZ) < ROAM_RADIUS - 300);
    }
    if (nearbyRoads.length === 0) return;
    for (let attempt = 0; attempt < 30; attempt++) {
      roamCursor = (roamCursor + 3) % groundTotal;
      const vehicle = vehicles[elevatedTotal + roamCursor];
      if (Math.hypot(vehicle.position.x - anchorX, vehicle.position.z - anchorZ) < ROAM_RADIUS) continue;
      const road = nearbyRoads[Math.floor(random() * nearbyRoads.length)];
      const direction: 1 | -1 = random() > 0.5 ? 1 : -1;
      const segmentIndex = direction === 1
        ? Math.floor(random() * (road.points.length - 1))
        : 1 + Math.floor(random() * (road.points.length - 1));
      const start = road.points[segmentIndex];
      const distance = Math.hypot(start[0] - anchorX, start[1] - anchorZ);
      if (distance < ROAM_MIN_SPAWN || distance > ROAM_RADIUS - 100) continue;
      vehicle.route = road.points;
      vehicle.direction = direction;
      vehicle.segmentIndex = segmentIndex;
      vehicle.segmentProgress = 0;
      vehicle.laneOffset = road.width * 0.24 + random() * 0.6;
      const end = road.points[segmentIndex + direction];
      vehicle.heading = Math.atan2(end[1] - start[1], end[0] - start[0]);
      vehicle.previousHeading = vehicle.heading;
      vehicle.position.set(
        start[0] - Math.sin(vehicle.heading) * vehicle.laneOffset * direction,
        TRAFFIC_GROUND_Y,
        start[1] + Math.cos(vehicle.heading) * vehicle.laneOffset * direction,
      );
      vehicle.previousPosition.copy(vehicle.position);
    }
  };

  // Put the deck vehicles on their decks before the first frame.
  for (const vehicle of deckVehicles) {
    stepVehicle(vehicle, 0);
    vehicle.previousPosition.copy(vehicle.position);
    vehicle.previousHeading = vehicle.heading;
  }
  // Drawn at the latest poses (blend starts at 1) until the first update.
  uploadPoses();
  return {
    follow(anchor) {
      anchorX = anchor.x;
      anchorZ = anchor.z;
    },
    update(dt, frameMs) {
      overloadCooldown = frameMs > TRAFFIC_LONG_FRAME_MS ? 2.5 : Math.max(0, overloadCooldown - dt);
      currentTickHz = overloadCooldown > 0 ? TRAFFIC_THROTTLED_TICK_HZ : TRAFFIC_BASE_TICK_HZ;
      const step = 1 / currentTickHz;
      accumulator = Math.min(accumulator + dt, step * TRAFFIC_MAX_CATCH_UP_STEPS);
      let steps = 0;
      while (accumulator >= step && steps < TRAFFIC_MAX_CATCH_UP_STEPS) {
        simulationTime += step;
        recallRoamingVehicles();
        for (const vehicle of vehicles) stepVehicle(vehicle, step);
        accumulator -= step;
        steps++;
      }
      if (steps > 0) uploadPoses();
      // The only per-frame change. While paused this is not called at all,
      // so the blend, like the poses, stays where the last frame left it.
      blend.value = clamp(accumulator / step, 0, 1);
    },
    dispose() {
      parent.remove(trafficRoot);
      // Releases the instance matrix and colour buffers; the geometries
      // release the shared pose buffer.
      bodies.dispose();
      cabins.dispose();
      bodyGeometry.dispose();
      cabinGeometry.dispose();
      bodyMaterial.dispose();
      cabinMaterial.dispose();
    },
    get vehicleCount() {
      return visibleVehicles;
    },
    get tickHz() {
      return currentTickHz;
    },
  };
}
