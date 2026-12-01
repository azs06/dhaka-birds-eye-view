import * as THREE from "three";
import {
  type BusTerminal, GABTOLI_BUS_TERMINAL, type LatLon, SAYEDABAD_BUS_TERMINAL,
} from "../../ground-infrastructure";
import { distanceToSegmentSquared, pointInPolygon, seededRandom } from "../../../lib/math";
import { polygonShape } from "../../osm-world";
import { elevatedRoadCorridor } from "../../transit-corridors";
import type { MapPoint } from "../../types";
import type { LandmarkBuildContext } from "../context";

export function buildBusTerminal(ctx: LandmarkBuildContext) {
  const {
    landmark, toLocal, yardPaving, group, paleConcrete, cream, tinRoof, solidBox, addBox, plantGrey, clearSite,
    busBodyGeometry, busPaint, busWindowGeometry, busGlass, BUS_LIVERIES,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // An intercity bus terminal: an oil-stained paved yard on the OSM
  // outline, the counter halls and sheds that stand on it, and coaches
  // parked nose-in at an angle down both sides of every service aisle.
  // Built in world axes (heading 0), so local offsets are world offsets.
  // The yard is never struck; the halls are solid; the parked coaches are
  // not (they are lower than the bird's ground clearance checks need).
  const sayedabad = landmark.kind === "sayedabad-bus-terminal";
  const terminal: BusTerminal = sayedabad ? SAYEDABAD_BUS_TERMINAL : GABTOLI_BUS_TERMINAL;
  boundsCollider = false;
  const GROUND = -0.9; // world y = 0
  // Below every road tier (shoulders start at 0.7), so the streets that
  // bound the yard draw over its edge.
  const YARD = GROUND + 0.45;
  const local = (points: LatLon[]) => points.map(([lat, lon]) => toLocal(lat, lon) as MapPoint);
  const yard = local(terminal.yard);
  const paving = new THREE.ShapeGeometry(polygonShape(yard));
  paving.rotateX(-Math.PI / 2);
  const pavingMesh = new THREE.Mesh(paving, yardPaving);
  pavingMesh.position.y = YARD;
  group.add(pavingMesh);
  const rings = terminal.blocks.map((entry) => local(entry.ring));
  terminal.blocks.forEach((entry, index) => {
    const shape = polygonShape(rings[index]);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: entry.height, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2), index % 2 === 0 ? paleConcrete : cream);
    body.position.y = GROUND;
    const cap = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2), tinRoof);
    cap.position.y = GROUND + entry.height;
    group.add(body, cap);
    const xs = rings[index].map(([x]) => x);
    const zs = rings[index].map(([, z]) => z);
    solidBox(
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...zs) + Math.max(...zs)) / 2,
      (Math.max(...xs) - Math.min(...xs)) / 2,
      (Math.max(...zs) - Math.min(...zs)) / 2,
      GROUND + entry.height + 0.4,
    );
  });
  // An open tin shed: a roof on two rows of posts (local centre, size).
  const shed = (x: number, z: number, sizeX: number, sizeZ: number, height = 4.6) => {
    addBox(group, [sizeX, 0.3, sizeZ], [x, GROUND + height, z], tinRoof);
    const alongX = sizeX >= sizeZ;
    const run = alongX ? sizeX : sizeZ;
    const across = (alongX ? sizeZ : sizeX) / 2 - 0.6;
    for (let step = -run / 2 + 1; step <= run / 2 - 0.9; step += (run - 2) / Math.max(1, Math.round(run / 9))) {
      for (const side of [-1, 1]) {
        addBox(group, [0.35, height, 0.35], alongX ? [x + step, GROUND + height / 2, z + side * across] : [x + side * across, GROUND + height / 2, z + step], plantGrey);
      }
    }
  };
  if (sayedabad) {
    // Not in OSM: the passenger sheds in front of the south counter block
    // and along the west side of the yard.
    shed(38, 87, 76, 9);
    shed(-62, 96, 9, 44);
    clearSite(45, -37, 73, 71);
    clearSite(30, 70, 125, 34);
    clearSite(85, 108, 65, 4);
    clearSite(-70, 113, 25, 9);
    perchTarget = [38, 100];
  } else {
    clearSite(-112.5, -20, 92.5, 25);
    clearSite(74, -28.5, 94, 33.5);
    clearSite(50, 25, 110, 20);
    clearSite(72.5, 53.5, 72.5, 8.5);
    clearSite(67, 65, 48, 3.5);
    clearSite(-77.5, 13.5, 17.5, 8.5);
    perchTarget = [30, -38];
  }

  // Parked coaches. Each aisle is walked at one bay pitch; a coach stands
  // at 60° to it on either side, nose to the aisle. A bay is dropped if it
  // leaves the yard, crowds a hall, another aisle or a coach already
  // parked, or stands under an elevated road's deck or pier.
  const BAY_ANGLE = Math.PI / 3;
  const BAY_PITCH = 3.75;
  const HALF_LENGTH = 5.8;
  // Gabtoli's outline is road centrelines (Mirpur Road and the outer
  // loop), so its coaches stand further in.
  const EDGE_GAP = sayedabad ? 6 : 10;
  const aisles = terminal.aisles.map(local);
  const elevated = elevatedRoadCorridor();
  const random = seededRandom(sayedabad ? 4_101 : 4_217);
  const edgeDistance = (x: number, z: number, ring: MapPoint[]) => {
    let best = Infinity;
    for (let index = 0; index < ring.length; index++) {
      const [ax, az] = ring[index];
      const [bx, bz] = ring[(index + 1) % ring.length];
      best = Math.min(best, distanceToSegmentSquared(x, z, ax, az, bx, bz));
    }
    return Math.sqrt(best);
  };
  const chainDistance = (x: number, z: number, chain: MapPoint[]) => {
    let best = Infinity;
    for (let index = 1; index < chain.length; index++) {
      best = Math.min(best, distanceToSegmentSquared(x, z, chain[index - 1][0], chain[index - 1][1], chain[index][0], chain[index][1]));
    }
    return Math.sqrt(best);
  };
  const bays: Array<{ x: number; z: number; dx: number; dz: number }> = [];
  aisles.forEach((aisle, aisleIndex) => {
    let carried = BAY_PITCH;
    for (let index = 1; index < aisle.length; index++) {
      const [x1, z1] = aisle[index - 1];
      const [x2, z2] = aisle[index];
      const length = Math.hypot(x2 - x1, z2 - z1);
      if (length < 0.5) continue;
      const tx = (x2 - x1) / length;
      const tz = (z2 - z1) / length;
      for (; carried < length; carried += BAY_PITCH) {
        for (const side of [-1, 1]) {
          // The coach's long axis: the aisle direction swung 60° to this side.
          const cos = Math.cos(BAY_ANGLE * side);
          const sin = Math.sin(BAY_ANGLE * side);
          const dx = tx * cos - tz * sin;
          const dz = tx * sin + tz * cos;
          const x = x1 + tx * carried + dx * (HALF_LENGTH + 4.4);
          const z = z1 + tz * carried + dz * (HALF_LENGTH + 4.4);
          const probes: MapPoint[] = [[x, z], [x + dx * HALF_LENGTH, z + dz * HALF_LENGTH], [x - dx * HALF_LENGTH, z - dz * HALF_LENGTH]];
          if (probes.some(([px, pz]) => !pointInPolygon(px, pz, yard) || edgeDistance(px, pz, yard) < EDGE_GAP)) continue;
          if (probes.some(([px, pz]) => rings.some((ring) => pointInPolygon(px, pz, ring) || edgeDistance(px, pz, ring) < 3))) continue;
          if (probes.some(([px, pz]) => aisles.some((other, otherIndex) => chainDistance(px, pz, other) < (otherIndex === aisleIndex ? 2.6 : 4.2)))) continue;
          if (probes.some(([px, pz]) => elevated.blocksCircle(group.position.x + px, group.position.z + pz, 3))) continue;
          if (bays.some((bay) => {
            const others: MapPoint[] = [[bay.x, bay.z], [bay.x + bay.dx * HALF_LENGTH, bay.z + bay.dz * HALF_LENGTH], [bay.x - bay.dx * HALF_LENGTH, bay.z - bay.dz * HALF_LENGTH]];
            return probes.some(([px, pz]) => others.some(([ox, oz]) => Math.hypot(px - ox, pz - oz) < 3.1));
          })) continue;
          // The slot is taken either way; a fifth of the bays stand empty.
          bays.push({ x, z, dx, dz });
        }
      }
      carried -= length;
    }
  });
  const parked = bays.filter(() => random() > 0.2);
  const bodies = new THREE.InstancedMesh(busBodyGeometry, busPaint, parked.length);
  const windows = new THREE.InstancedMesh(busWindowGeometry, busGlass, parked.length);
  bodies.name = `${landmark.label} parked coaches`;
  const bayMatrix = new THREE.Matrix4();
  const bayColor = new THREE.Color();
  parked.forEach((bay, index) => {
    const turn = -Math.atan2(bay.dz, bay.dx) + (random() - 0.5) * 0.05;
    bayMatrix.makeRotationY(turn).setPosition(bay.x, YARD + 0.45 + 1.45, bay.z);
    bodies.setMatrixAt(index, bayMatrix);
    bayMatrix.setPosition(bay.x, YARD + 0.45 + 2.05, bay.z);
    windows.setMatrixAt(index, bayMatrix);
    bodies.setColorAt(index, bayColor.setHex(BUS_LIVERIES[Math.floor(random() * BUS_LIVERIES.length)]));
  });
  bodies.instanceMatrix.needsUpdate = true;
  windows.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  group.add(bodies, windows);
  return { perchTarget, boundsCollider };
}
