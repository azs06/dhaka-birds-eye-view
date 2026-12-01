import * as THREE from "three";
import { seededRandom } from "../../../lib/math";
import type { LandmarkBuildContext } from "../context";

export function buildBotanicalGarden(ctx: LandmarkBuildContext) {
  const {
    landmarkLightCanopy, landmarkCanopy, landmarkKrishnachura, cosH, sinH, treeCrownGeo, group, paleConcrete, addBox,
    salmon, monumentRed, addCylinder, addSweptBox, clearOval, addPalm, redBrick, recess, solidBox, solid,
    stationCream, seatGreen, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // National Botanical Garden, Mirpur: an 84 ha closed woodland of
  // mahogany, rain trees and palms round many ponds, which reads from the
  // air as one lumpy dark green mass. Inside it, the ≈170 m rose-garden
  // path circle on open lawn, a low dark arched shade-net orchid house, and
  // a slim concrete watch tower with an open deck above the canopy. At the
  // south, the cream-pillared gate with its flat salmon-pink cornice.
  boundsCollider = false;
  // Canopy masses: broad low domes packed edge to edge over the garden
  // lawn (DHAKA_PARKS row), kept off the map's ponds (circles that cover
  // public/dhaka-map.json water, as east/south metres from the table
  // point) and off the open rose garden.
  const PONDS: Array<[number, number, number]> = [
    [99, -315, 51], [315, -51, 33], [45, -345, 33], [-111, 153, 27], [303, -93, 27], [-297, -141, 21], [189, 261, 21],
    [291, -123, 21], [141, -261, 20], [255, 291, 20], [-291, -117, 20], [9, -273, 16], [231, 273, 16], [-105, 351, 15],
    [-87, 351, 15], [-123, 123, 15], [159, -237, 15], [213, 267, 15], [279, 303, 15], [-105, 117, 15], [-171, -123, 15],
    [171, 243, 15], [153, -339, 15], [-123, 351, 11], [333, -15, 11], [213, -75, 9], [-291, -93, 9], [3, -297, 9],
    [-279, -93, 9], [21, -291, 9], [-273, -183, 9], [-291, -165, 9], [-69, 351, 9], [141, -237, 9], [-135, 345, 9],
    [297, -15, 9], [-69, 363, 9], [-303, -165, 9], [57, -273, 9], [3, -255, 9],
  ];
  const PARK_ANGLE = 0.1;
  // Mostly deep green, a lighter crown here and there, and the odd
  // flowering krishnachura.
  const canopyMats: THREE.Material[] = [];
  for (let index = 0; index < 18; index++) canopyMats.push(index % 4 === 1 ? landmarkLightCanopy : landmarkCanopy);
  canopyMats.push(landmarkKrishnachura);
  const ORCHID: [number, number] = [-96, 40];
  const TOWER: [number, number] = [94, -42];
  // The real gate (23.816639, 90.348489) lies ≈170 m south of where this
  // lawn ends, so it stands on the lawn's south edge on the same line, as
  // east/south metres from the table point.
  const GATE: [number, number] = [3, 320];
  const rng = seededRandom(52_331);
  const SPACING = 42;
  for (let dz = -330; dz <= 330; dz += SPACING) {
    for (let dx = -440; dx <= 440; dx += SPACING) {
      const wx = dx + (rng() - 0.5) * SPACING * 0.7;
      const wz = dz + (rng() - 0.5) * SPACING * 0.7;
      const radius = 18 + rng() * 7;
      const ex = wx * Math.cos(PARK_ANGLE) + wz * Math.sin(PARK_ANGLE);
      const ez = -wx * Math.sin(PARK_ANGLE) + wz * Math.cos(PARK_ANGLE);
      if ((ex / 430) ** 2 + (ez / 322) ** 2 > 1) continue;
      if (Math.hypot(wx, wz) < 100 + radius * 0.4) continue;
      if ([ORCHID, TOWER].some(([sx, sz]) => {
        const [ox, oz] = [sx * cosH + sz * sinH, -sx * sinH + sz * cosH];
        return Math.hypot(wx - ox, wz - oz) < 18 + radius * 0.7;
      }) || Math.hypot(wx - GATE[0], wz - GATE[1]) < 30 + radius * 0.7) continue;
      if (PONDS.some(([px, pz, pr]) => Math.hypot(wx - px, wz - pz) < pr + radius * 0.75)) continue;
      const [lx, lz] = [wx * cosH - wz * sinH, wx * sinH + wz * cosH];
      const crown = new THREE.Mesh(treeCrownGeo, canopyMats[Math.floor(rng() * canopyMats.length)]);
      crown.position.set(lx, radius * 0.36, lz);
      crown.scale.set(radius, radius * (0.5 + rng() * 0.16), radius * (0.85 + rng() * 0.3));
      crown.rotation.y = rng() * Math.PI;
      group.add(crown);
    }
  }
  // The rose garden: a path circle on open lawn with low rose beds.
  const roseRing = new THREE.Mesh(new THREE.RingGeometry(82, 86, 64), paleConcrete);
  roseRing.rotation.x = -Math.PI / 2;
  roseRing.position.y = 0.16;
  group.add(roseRing);
  for (const [ringRadius, beds] of [[24, 8], [44, 12], [64, 16]] as const) {
    for (let bed = 0; bed < beds; bed++) {
      const angle = ((bed + 0.5) / beds) * Math.PI * 2;
      const rose = addBox(group, [6, 0.4, 2], [Math.sin(angle) * ringRadius, 0.2, Math.cos(angle) * ringRadius], bed % 2 ? salmon : monumentRed);
      rose.rotation.y = angle + Math.PI / 2;
    }
  }
  addCylinder(group, 7, 7, 0.5, [0, 0.25, 0], monumentRed, 18);
  addSweptBox(group, [[-84, 0.2, 0], [84, 0.2, 0]], 1.6, 0.2, paleConcrete);
  addSweptBox(group, [[0, 0.22, -84], [0, 0.22, 84]], 1.6, 0.2, paleConcrete);
  clearOval(0, 0, 88, 88);
  for (const [tx, tz] of [[30, 40], [-36, -30], [44, -48], [-50, 52], [70, 20], [-74, -12]] as const) addPalm(group, tx, tz, 11, 0.05, tx);
  // The orchid house: a low arched shade-net shed on a brick plinth.
  addBox(group, [31, 0.8, 11], [ORCHID[0], 0.4, ORCHID[1]], redBrick);
  const net = addCylinder(group, 5, 5, 30, [ORCHID[0], 0.8, ORCHID[1]], recess, 12);
  net.rotation.z = Math.PI / 2;
  net.scale.set(1, 1, 0.8);
  solidBox(ORCHID[0], ORCHID[1], 15.5, 5.5, 5);
  // The watch tower: a square shaft, an open deck with rails, a thin roof.
  addBox(group, [4, 14, 4], [TOWER[0], 7, TOWER[1]], paleConcrete);
  addBox(group, [7.4, 0.5, 7.4], [TOWER[0], 13.2, TOWER[1]], paleConcrete);
  for (const side of [-1, 1]) {
    addBox(group, [7.4, 1.1, 0.12], [TOWER[0], 14.0, TOWER[1] + side * 3.64], paleConcrete);
    addBox(group, [0.12, 1.1, 7.4], [TOWER[0] + side * 3.64, 14.0, TOWER[1]], paleConcrete);
  }
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) addBox(group, [0.25, 2.6, 0.25], [TOWER[0] + cx * 3.4, 14.7, TOWER[1] + cz * 3.4], paleConcrete);
  addBox(group, [8.2, 0.3, 8.2], [TOWER[0], 16.1, TOWER[1]], paleConcrete);
  solid(TOWER[0], TOWER[1], 3.8, 16.3);
  perchTarget = [TOWER[0], TOWER[1]];
  // The main gate, its front to the south-south-east (≈160°), with the
  // brick boundary wall either side.
  const [gateX, gateZ] = [GATE[0] * cosH - GATE[1] * sinH, GATE[0] * sinH + GATE[1] * cosH];
  const gate = new THREE.Group();
  gate.position.set(gateX, 0, gateZ);
  const frontX = Math.sin((160 * Math.PI) / 180);
  const frontZ = -Math.cos((160 * Math.PI) / 180);
  gate.rotation.y = Math.atan2(frontX * cosH - frontZ * sinH, frontX * sinH + frontZ * cosH);
  group.add(gate);
  for (const side of [-1, 1]) {
    addBox(gate, [1.4, 9, 1.4], [side * 5.6, 4.5, 0], stationCream);
    addBox(gate, [1.4, 7, 1.4], [side * 9.2, 3.5, 0], stationCream);
    addBox(gate, [2.8, 1.1, 2.6], [side * 9.2, 7.4, 0], salmon);
    addBox(gate, [1.2, 5, 1.2], [side * 12.4, 2.5, 0], stationCream);
    addBox(gate, [2.4, 0.9, 2.2], [side * 12.4, 5.4, 0], salmon);
    addBox(gate, [46, 2.5, 0.5], [side * 36, 1.25, 0], redBrick);
  }
  addBox(gate, [14.6, 1.6, 2.8], [0, 9.8, 0], salmon);
  addBox(gate, [13.6, 0.4, 2.2], [0, 8.8, 0], stationCream);
  addBox(gate, [9.4, 1.4, 0.3], [0, 7.6, 0], paleConcrete);
  addBox(gate, [9.8, 3, 0.2], [0, 1.5, 0], seatGreen);
  solidBox(gateX, gateZ, 8, 2, 10.6);
  clearSite(gateX, gateZ + 8, 30, 12);
  return { perchTarget, boundsCollider };
}
