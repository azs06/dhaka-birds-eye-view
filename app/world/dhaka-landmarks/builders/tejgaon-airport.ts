import * as THREE from "three";
import { type LatLon, TEJGAON_AIRPORT } from "../../ground-infrastructure";
import { polygonShape } from "../../osm-world";
import type { MapPoint } from "../../types";
import type { LandmarkBuildContext } from "../context";

export function buildTejgaonAirport(ctx: LandmarkBuildContext) {
  const {
    toLocal, group, addBox, cosH, sinH, colliders, airfieldGrass, agedConcrete, wornAsphalt, fadedPaint, hangarWall,
    tinRoof, paleConcrete, roofGrey, addCylinder, plantGrey, monumentRed,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Tejgaon Airport, the city's first, now the Air Force's Base Bashar.
  // Local +Z runs down runway 17/35 (bearing 164.4°) and local +X points
  // east across the taxiway loop to the aprons and hangars; every outline
  // is an OSM chain from TEJGAON_AIRPORT turned into this frame. The
  // runway is disused, so its paint is worn: faded, with dashes missing.
  // Paving is flat and never struck; hangars and buildings are solid.
  boundsCollider = false;
  const GROUND = -0.9; // world y = 0
  const field = TEJGAON_AIRPORT;
  const local = (points: LatLon[]) => points.map(([lat, lon]) => toLocal(lat, lon) as MapPoint);
  const ground = (points: MapPoint[], y: number, material: THREE.Material) => {
    const geometry = new THREE.ShapeGeometry(polygonShape(points));
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = GROUND + y;
    group.add(mesh);
  };
  // A strip of paving along a chain: one flat box per leg, run on past
  // each joint so the bends close up.
  const strip = (points: MapPoint[], width: number, y: number, material: THREE.Material) => {
    for (let index = 1; index < points.length; index++) {
      const [x1, z1] = points[index - 1];
      const [x2, z2] = points[index];
      const length = Math.hypot(x2 - x1, z2 - z1);
      if (length < 0.5) continue;
      const leg = addBox(group, [width, 0.16, length + width * 0.5], [(x1 + x2) / 2, GROUND + y - 0.08, (z1 + z2) / 2], material);
      leg.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    }
  };
  // A flat-roofed block on an OSM outline, struck as the world-axis box
  // round it. The column also keeps the map's own copy of the building
  // and any generic plot off the spot.
  const block = (ring: LatLon[], height: number, wall: THREE.Material, roof: THREE.Material) => {
    const points = local(ring);
    const shape = polygonShape(points);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2), wall);
    body.position.y = GROUND;
    const cap = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2), roof);
    cap.position.y = GROUND + height;
    group.add(body, cap);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of points) {
      const wx = group.position.x + x * cosH + z * sinH;
      const wz = group.position.z - x * sinH + z * cosH;
      minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
      minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
    }
    colliders.push({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, halfWidth: (maxX - minX) / 2, halfDepth: (maxZ - minZ) / 2, top: height + 0.5 });
  };

  // Mown grass inside the fence (above park turf, below map water).
  ground(local(field.boundary), 0.36, airfieldGrass);
  // Aprons, then the taxiway loop and its stubs over them.
  for (const apron of field.aprons) ground(local(apron), 0.44, agedConcrete);
  for (const taxiway of field.taxiways) strip(local(taxiway), 23, 0.52, agedConcrete);

  // Runway 17/35: concrete shoulders, asphalt, and what is left of the paint.
  const LENGTH = field.runway.length;
  const WIDTH = field.runway.width;
  const HALF = LENGTH / 2;
  addBox(group, [WIDTH + 15, 0.2, LENGTH + 60], [0, GROUND + 0.5, 0], agedConcrete);
  addBox(group, [WIDTH, 0.2, LENGTH], [0, GROUND + 0.65, 0], wornAsphalt);
  const PAINT = GROUND + 0.78;
  const paint = (x: number, z: number, sizeX: number, sizeZ: number) => addBox(group, [sizeX, 0.06, sizeZ], [x, PAINT, z], fadedPaint);
  for (const side of [-1, 1]) paint(side * (WIDTH / 2 - 1.5), 0, 0.9, LENGTH - 20);
  let dash = 0;
  for (let z = -HALF + 110; z < HALF - 110; z += 60) {
    // About one dash in five has worn away.
    if ((dash++ * 7 + 3) % 5 !== 0) paint(0, z, 0.9, 30);
  }
  // Seven-segment numerals, read by a pilot on approach: `towards` is the
  // way that pilot is flying along local Z.
  const SEGMENTS: Record<string, string> = { "1": "i", "3": "abgcd", "5": "afgcd", "7": "abc" };
  const numeral = (digit: string, across: number, z: number, towards: 1 | -1) => {
    const W = 5.5, H = 16, S = 1.5;
    const bars: Record<string, [number, number, number, number]> = {
      a: [0, H / 2, W + S, S], g: [0, 0, W + S, S], d: [0, -H / 2, W + S, S],
      f: [-W / 2, H / 4, S, H / 2 + S], b: [W / 2, H / 4, S, H / 2 + S],
      e: [-W / 2, -H / 4, S, H / 2 + S], c: [W / 2, -H / 4, S, H / 2 + S],
      i: [0, 0, S, H + S],
    };
    for (const key of SEGMENTS[digit]) {
      const [u, v, sizeU, sizeV] = bars[key];
      paint(-towards * (across + u), z + towards * v, sizeU, sizeV);
    }
  };
  for (const [towards, digits] of [[1, "17"], [-1, "35"]] as const) {
    const threshold = -towards * HALF;
    for (let bar = -6; bar <= 6; bar++) {
      if (bar !== 0) paint(bar * 3.1, threshold + towards * 22, 1.8, 30);
    }
    numeral(digits[0], -5.6, threshold + towards * 56, towards);
    numeral(digits[1], 5.6, threshold + towards * 56, towards);
    for (const side of [-1, 1]) {
      for (const offset of [150, 300, 600]) paint(side * 9, threshold + towards * offset, 3, 22);
      paint(side * 10, threshold + towards * 420, 6, 45);
    }
  }

  // Hangars (metal sheds) and the base's other buildings.
  for (const hangar of field.hangars) block(hangar.ring, hangar.height, hangarWall, tinRoof);
  for (const building of field.buildings) block(building.ring, building.height, paleConcrete, roofGrey);
  // Helipads on the east aprons: a painted ring each.
  for (const [lat, lon, diameter] of field.helipads) {
    const [x, z] = toLocal(lat, lon);
    addCylinder(group, diameter / 2 + 1.6, diameter / 2 + 1.6, 0.04, [x, GROUND + 0.48, z], fadedPaint, 20);
    addCylinder(group, diameter / 2 + 0.7, diameter / 2 + 0.7, 0.04, [x, GROUND + 0.52, z], agedConcrete, 20);
    paint(x, z, 0.8, diameter * 0.6).position.y = GROUND + 0.57;
  }
  const [sockX, sockZ] = toLocal(...field.windsock);
  addCylinder(group, 0.18, 0.18, 7, [sockX, GROUND + 3.5, sockZ], plantGrey, 6);
  addBox(group, [3.2, 0.8, 0.8], [sockX + 1.6, GROUND + 6.6, sockZ], monumentRed);
  const hero = local(field.hangars[0].ring);
  perchTarget = [
    hero.reduce((sum, [x]) => sum + x, 0) / hero.length,
    hero.reduce((sum, [, z]) => sum + z, 0) / hero.length,
  ];
  return { perchTarget, boundsCollider };
}
