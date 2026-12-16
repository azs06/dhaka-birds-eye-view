import { DECK_HALF, deckY, HATIRJHEEL_WAYS } from "./hatirjheel-deck";
import { createRickshaws, rickshaw } from "./rickshaw";
import { TrafficSpace, type TrafficPose } from "./traffic-space";
import * as THREE from "three";
import { ELEVATED_ROAD_GROUND } from "./elevated-roads";
import { clamp, seededRandom } from "../lib/math";
import { elevatedRoadLayouts, longestGroundRun, trafficRoadLength } from "./transit-corridors";
import type { MapPoint, OsmMapData } from "./types";

export type TrafficSimulation = {
  update: (dt: number, frameMs: number) => void;
  /** Where the viewer is, so a share of the vehicles can keep to roads nearby. */
  prepareView: (frustum: THREE.Frustum) => void;
  follow: (anchor: THREE.Vector3) => void;
  dispose: () => void;
  readonly vehicleCount: number;
  readonly tickHz: number;
};
// Dimensions in metres. The local +X end is the front of the vehicle.
const car = { length: 6.2, width: 3, height: 1.55, cabinLength: 3.15, cabinHeight: 1.15, cabinOffset: 0 };
const van = { length: 7, width: 3, height: 1.6, cabinLength: 5.8, cabinHeight: 1.8, cabinOffset: -0.35 };
const bus = { length: 11.5, width: 3, height: 1.8, cabinLength: 11, cabinHeight: 2, cabinOffset: 0 };
const truck = { length: 9, width: 3, height: 1.65, cabinLength: 2.8, cabinHeight: 1.95, cabinOffset: 3 };
function vehicleModel(sample: number, major: boolean) {
  if (sample < 0.6) return car;
  if (sample < 0.8 || !major) return van;
  return sample < 0.92 ? bus : truck;
}

type TrafficVehicle = TrafficPose & {
  model: typeof car | typeof rickshaw;
  route: MapPoint[];
  onLakeBridge: boolean;
  /** Height of the vehicle's centre at each route point (elevated decks), or null on the ground. */
  routeY: number[] | null;
  /** Index into the elevated routes (one-way decks run on into the next chain), or -1. */
  elevatedRoute: number;
  /** Joined a two-way bridge from a ramp: leaves at the bridge's next end. */
  visitor: boolean;
  segmentIndex: number;
  segmentProgress: number;
  direction: 1 | -1;
  laneOffset: number;
  blockedSeconds: number;
  speed: number;
  baseSpeed: number;
  phase: number;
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
  // Both mapped carriageways use the same two-way deck. Simulate one
  // centreline so opposite lanes stay clear of the median and arch ribs.
  const lakeRoad = roads.find((road) => HATIRJHEEL_WAYS.has(road.id));
  if (lakeRoad && lakeRoad.points.length >= 2) {
    const offset = lakeRoad.id === 444229773 ? 3.5 : -3.5;
    const ends = [lakeRoad.points[0], lakeRoad.points[lakeRoad.points.length - 1]];
    const points = ends.map(([x, z]): MapPoint =>
      [x + offset * Math.cos(0.733), z - offset * Math.sin(0.733)]);
    roads = roads.filter((road) => !HATIRJHEEL_WAYS.has(road.id));
    roads.push({ ...lakeRoad, points });
  }
  const routes = selectTrafficRoads(roads);
  if (routes.length === 0) return null;

  const random = seededRandom(9_047);
  const modelRandom = seededRandom(4_721);
  const space = new TrafficSpace();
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
  const elevatedTarget = Math.min(TRAFFIC_ELEVATED_MAX_VEHICLES, Math.round(elevatedLength / TRAFFIC_ELEVATED_METERS_PER_VEHICLE));
  const capacity = vehicleTotal + elevatedTarget;
  const routeForIndex = (index: number) => {
    if (index < majorVehicleCount && majorRoutes.length > 0) return majorRoutes[index % majorRoutes.length];
    const pool = localRoutes.length > 0 ? localRoutes : majorRoutes;
    return pool.length > 0 ? pool[index % pool.length] : routes[index % routes.length];
  };
  const trafficRoot = new THREE.Group();
  trafficRoot.name = "Sampled real-time traffic";
  parent.add(trafficRoot);

  const bodyGeometry = new THREE.BoxGeometry();
  const cabinGeometry = new THREE.BoxGeometry();
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.18 });
  const cabinMaterial = new THREE.MeshStandardMaterial({ color: 0x6f898b, roughness: 0.23, metalness: 0.16 });
  const bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, capacity);
  const cabins = new THREE.InstancedMesh(cabinGeometry, cabinMaterial, capacity);
  bodies.name = "Traffic vehicle bodies";
  cabins.name = "Traffic vehicle cabins";
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cabins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
    const segmentLength = Math.max(0.01, Math.hypot(end[0] - start[0], end[1] - start[1]));
    const segmentProgress = random() * segmentLength;
    const laneOffset = -road.width * 0.25 - random() * 0.25;
    // Pedal traffic favours side streets and stays off trunks, motorways and decks.
    const share = !road.major ? 0.45 : road.kind === "secondary" ? 0.2 : road.kind === "primary" ? 0.08 : 0;
    const sample = modelRandom();
    const model = sample < share ? rickshaw : vehicleModel((sample - share) / (1 - share), road.major);
    const sizeScale = model === rickshaw ? 1 : 0.85 + random() * 0.4;
    const position = new THREE.Vector3();
    const baseSpeed = model === rickshaw ? 3.5 + random() * 2 : road.major ? 11 + random() * 8 : 6 + random() * 6;
    vehicles.push({
      model,
      visitor: false,
      route: road.points,
      onLakeBridge: HATIRJHEEL_WAYS.has(road.id),
      routeY: null,
      elevatedRoute: -1,
      segmentIndex,
      segmentProgress,
      direction,
      laneOffset,
      sizeScale,
      blockedSeconds: 0,
      speed: baseSpeed,
      baseSpeed,
      phase: random() * Math.PI * 2,
      position,
      previousPosition: position.clone(),
      heading: 0,
      previousHeading: 0,
    });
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
  for (let index = 0; index < elevatedTarget; index++) {
    const { index: routeIndex, route, along } = routeAtDistance(((index + random() * 0.8) / elevatedTarget) * elevatedLength);
    let segmentIndex = 0;
    let travelled = 0;
    while (segmentIndex < route.points.length - 2) {
      const step = Math.hypot(route.points[segmentIndex + 1][0] - route.points[segmentIndex][0], route.points[segmentIndex + 1][1] - route.points[segmentIndex][1]);
      if (travelled + step > along) break;
      travelled += step;
      segmentIndex++;
    }
    const direction: 1 | -1 = route.oneWay || random() > 0.5 ? 1 : -1;
    const progress = along - travelled;
    const segmentLength = Math.hypot(route.points[segmentIndex + 1][0] - route.points[segmentIndex][0],
      route.points[segmentIndex + 1][1] - route.points[segmentIndex][1]);
    if (direction === -1) segmentIndex++;
    const baseSpeed = 12 + random() * 8;
    const position = new THREE.Vector3();
    const vehicle: TrafficVehicle = {
      model: vehicleModel(modelRandom(), true),
      visitor: false,
      route: route.points,
      onLakeBridge: false,
      routeY: route.ys,
      elevatedRoute: routeIndex,
      segmentIndex,
      segmentProgress: direction === 1 ? progress : segmentLength - progress,
      direction,
      laneOffset: route.laneOffsets[Math.floor(random() * route.laneOffsets.length)],
      sizeScale: Math.min(route.maxScale, 0.85 + random() * 0.4),
      blockedSeconds: 0,
      speed: baseSpeed,
      baseSpeed,
      phase: random() * Math.PI * 2,
      position,
      previousPosition: position.clone(),
      heading: 0,
      previousHeading: 0,
    };
    deckVehicles.push(vehicle);
  }
  let simulationTime = 0;
  let accumulator = 0;
  let overloadCooldown = 0;
  let currentTickHz = TRAFFIC_BASE_TICK_HZ;
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const renderPosition = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const lateral = new THREE.Vector3(0, 0, 1);
  const incline = new THREE.Quaternion();
  const cabinOffset = new THREE.Vector3();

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
        jumped = true;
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
    // Heading already reverses with travel. Negative offsets keep traffic on the left.
    const side = vehicle.laneOffset;
    vehicle.position.set(
      THREE.MathUtils.lerp(start[0], end[0], ratio) - Math.sin(vehicle.heading) * side,
      vehicle.routeY ? THREE.MathUtils.lerp(vehicle.routeY[vehicle.segmentIndex], vehicle.routeY[nextIndex], ratio) : TRAFFIC_GROUND_Y,
      THREE.MathUtils.lerp(start[1], end[1], ratio) + Math.cos(vehicle.heading) * side,
    );
    if (vehicle.onLakeBridge) {
      // The two ends are symmetric. Use axial progress, excluding the
      // sideways lane offset, so even the first metre follows the ramp.
      const along = (2 * ratio - 1) * DECK_HALF;
      vehicle.position.y = 0.9 + deckY(along) + 0.07 + vehicle.model.height * vehicle.sizeScale / 2;
    }
    // Snap lane reversals and discontinuous route changes instead of sweeping
    // across oncoming lanes or interpolating across the city.
    if (jumped || vehicle.previousPosition.distanceToSquared(vehicle.position) > 8 * 8) resetPose(vehicle);
  };

  function resetPose(vehicle: TrafficVehicle) {
    vehicle.previousPosition.copy(vehicle.position);
    vehicle.previousHeading = vehicle.heading;
  }

  // Reserve starting footprints before the first draw. A crowded road may
  // have fewer usable slots than requested, especially on small maps.
  vehicles.unshift(...deckVehicles);
  let instanceTotal = 0;
  let elevatedTotal = 0;
  for (const vehicle of vehicles) {
    stepVehicle(vehicle, 0);
    resetPose(vehicle);
    if (!space.canPlace(vehicle)) continue;
    space.place(vehicle, vehicle.position);
    if (vehicle.routeY) elevatedTotal++;
    bodies.setColorAt(instanceTotal, new THREE.Color(palette[instanceTotal % palette.length]));
    vehicles[instanceTotal++] = vehicle;
  }
  vehicles.length = instanceTotal;
  const groundTotal = instanceTotal - elevatedTotal;
  const pedalCount = vehicles.filter((vehicle) => vehicle.model === rickshaw).length;
  const pedals = pedalCount ? createRickshaws(pedalCount) : null;
  if (pedals) trafficRoot.add(pedals);
  const colors = bodies.instanceColor!;
  colors.setUsage(THREE.DynamicDrawUsage);
  const originalColors = colors.array.slice();
  const bounds = new THREE.Sphere(new THREE.Vector3(), 0);
  const uploads = [bodies.instanceMatrix, cabins.instanceMatrix, colors];
  let visibleVehicles = elevatedTotal + Math.min(groundTotal, Math.max(8, Math.floor(groundTotal * 0.18)));

  // Trial moves must leave the old route, lane and progress intact when
  // blocked, including at a merge. Reuse one pair of scratch vectors.
  const trialPosition = new THREE.Vector3();
  const trialPrevious = new THREE.Vector3();
  const trial = {} as TrafficVehicle;
  function propose(vehicle: TrafficVehicle) {
    Object.assign(trial, vehicle);
    trial.position = trialPosition.copy(vehicle.position);
    trial.previousPosition = trialPrevious.copy(vehicle.previousPosition);
    return trial;
  }
  function commit(vehicle: TrafficVehicle) {
    if (!space.canPlace(trial, vehicle)) return false;
    space.place(vehicle, trial.position);
    trial.position = vehicle.position;
    trial.previousPosition = vehicle.previousPosition.copy(trial.previousPosition);
    Object.assign(vehicle, trial);
    vehicle.blockedSeconds = 0;
    return true;
  }

  // A tight bend or a blocked junction can leave cars waiting on each
  // other indefinitely. Use the same reversal as a road end if the opposite
  // lane is free. One-way decks can only recycle at a legal deck entrance.
  function rerouteBlocked(vehicle: TrafficVehicle) {
    const next = propose(vehicle);
    if (next.routeY && (elevatedRoutes[next.elevatedRoute].oneWay || next.visitor)) {
      respawnOnDeck(next);
    } else {
      const [x, z] = next.route[next.segmentIndex];
      next.segmentIndex += next.direction;
      const [endX, endZ] = next.route[next.segmentIndex];
      next.segmentProgress = Math.max(0.01, Math.hypot(endX - x, endZ - z)) - next.segmentProgress;
      next.direction = next.direction === 1 ? -1 : 1;
    }
    stepVehicle(next, 0);
    resetPose(next);
    commit(vehicle);
  }

  // Keep simulating all routes, but only interpolate heading and upload poses
  // for vehicles intersecting the current view, including the whole cabin.
  const renderVehicles = (alpha: number, frustum: THREE.Frustum) => {
    visibleVehicles = Math.min(instanceTotal, Math.max(visibleVehicles, elevatedTotal + Math.floor(12 + simulationTime * 120)));
    let count = 0;
    let visiblePedals = 0;
    for (let index = 0; index < visibleVehicles; index++) {
      const vehicle = vehicles[index];
      renderPosition.lerpVectors(vehicle.previousPosition, vehicle.position, alpha);
      bounds.center.copy(renderPosition);
      const { model, sizeScale } = vehicle;
      bounds.radius = (model.length / 2 + 1.5) * sizeScale;
      if (!frustum.intersectsSphere(bounds)) continue;
      let delta = vehicle.heading - vehicle.previousHeading;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      const heading = vehicle.previousHeading + delta * alpha;
      quaternion.setFromAxisAngle(up, -heading);
      if (vehicle.onLakeBridge) {
        const start = vehicle.route[vehicle.segmentIndex];
        const station = (renderPosition.x - start[0]) * Math.cos(heading)
          + (renderPosition.z - start[1]) * Math.sin(heading) - DECK_HALF;
        const half = model.length * sizeScale / 2;
        const rise = deckY(station + half) - deckY(station - half);
        quaternion.multiply(incline.setFromAxisAngle(lateral, Math.atan2(rise, 2 * half)));
      }
      if (!("cabinLength" in model)) {
        matrix.compose(renderPosition, quaternion, scale.setScalar(sizeScale));
        pedals!.setMatrixAt(visiblePedals++, matrix);
        continue;
      }
      scale.set(model.length, model.height, model.width).multiplyScalar(sizeScale);
      matrix.compose(renderPosition, quaternion, scale);
      bodies.setMatrixAt(count, matrix);
      cabinOffset.set(model.cabinOffset, (model.height + model.cabinHeight) * 0.5, 0);
      renderPosition.addScaledVector(cabinOffset.applyQuaternion(quaternion), sizeScale);
      scale.set(model.cabinLength, model.cabinHeight, model.width * 0.85).multiplyScalar(sizeScale);
      matrix.compose(renderPosition, quaternion, scale);
      cabins.setMatrixAt(count, matrix);
      const k = index * 3;
      colors.setXYZ(count, originalColors[k], originalColors[k + 1], originalColors[k + 2]);
      count++;
    }
    if (pedals) {
      pedals.count = visiblePedals;
      if (visiblePedals) {
        pedals.instanceMatrix.clearUpdateRanges();
        pedals.instanceMatrix.addUpdateRange(0, visiblePedals * 16);
        pedals.instanceMatrix.needsUpdate = true;
      }
    }
    bodies.count = cabins.count = count;
    if (!count) return;
    for (const attribute of uploads) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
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
    return [{ points, onLakeBridge: HATIRJHEEL_WAYS.has(road.id), x: middle[0], z: middle[1], width: road.kind === "motorway" || road.kind === "trunk" ? 17 : 14 }];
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
    if (!groundTotal || !Number.isFinite(anchorX) || localRoads.length === 0) return;
    if (Math.hypot(anchorX - nearbyX, anchorZ - nearbyZ) > 350) {
      nearbyX = anchorX;
      nearbyZ = anchorZ;
      nearbyRoads = localRoads.filter((road) => Math.hypot(road.x - anchorX, road.z - anchorZ) < ROAM_RADIUS - 300);
    }
    if (nearbyRoads.length === 0) return;
    for (let attempt = 0; attempt < 30; attempt++) {
      roamCursor = (roamCursor + 3) % groundTotal;
      const original = vehicles[elevatedTotal + roamCursor];
      if (original.model === rickshaw) continue;
      if (Math.hypot(original.position.x - anchorX, original.position.z - anchorZ) < ROAM_RADIUS) continue;
      const road = nearbyRoads[Math.floor(random() * nearbyRoads.length)];
      const direction: 1 | -1 = random() > 0.5 ? 1 : -1;
      const segmentIndex = direction === 1
        ? Math.floor(random() * (road.points.length - 1))
        : 1 + Math.floor(random() * (road.points.length - 1));
      const start = road.points[segmentIndex];
      const distance = Math.hypot(start[0] - anchorX, start[1] - anchorZ);
      if (distance < ROAM_MIN_SPAWN || distance > ROAM_RADIUS - 100) continue;
      const vehicle = propose(original);
      vehicle.route = road.points;
      vehicle.onLakeBridge = road.onLakeBridge;
      vehicle.direction = direction;
      vehicle.segmentIndex = segmentIndex;
      vehicle.segmentProgress = 0;
      vehicle.laneOffset = -road.width * 0.25 - random() * 0.25;
      stepVehicle(vehicle, 0);
      resetPose(vehicle);
      commit(original);
    }
  };

  let interpolation = 1;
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
        // Unprocessed cars still occupy their current positions. Earlier
        // moves reserve their interpolated paths for the rest of this tick.
        for (const vehicle of vehicles) resetPose(vehicle);
        recallRoamingVehicles();
        for (const vehicle of vehicles) {
          stepVehicle(propose(vehicle), step);
          if (!commit(vehicle)) {
            vehicle.speed = 0;
            vehicle.blockedSeconds += step;
            if (vehicle.blockedSeconds > 6 + vehicle.phase) rerouteBlocked(vehicle);
          }
        }
        accumulator -= step;
        steps++;
      }
      interpolation = clamp(accumulator / step, 0, 1);
    },
    prepareView(frustum) {
      renderVehicles(interpolation, frustum);
    },
    dispose() {
      parent.remove(trafficRoot);
      bodies.dispose();
      cabins.dispose();
      pedals?.dispose();
      pedals?.geometry.dispose();
      pedals?.material.dispose();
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
