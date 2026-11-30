import * as THREE from "three";
import { pointInPolygon, seededRandom } from "../../../lib/math";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildBaldhaGarden(ctx: LandmarkBuildContext) {
  const {
    toLocal, lawn, group, addSweptBox, whiteStone, addBox, water, paleConcrete, addCylinder, monumentRed, clearSite,
    roofGrey, solidBox, landmarkCanopy, landmarkLightCanopy, landmarkKrishnachura, addLandmarkTree, addPalm,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Baldha Garden, Wari: a narrow 229 m walled strip (OSM way 34597180)
  // running NNE beside Narinda Road, almost wholly under a closed canopy
  // of tall old trees and palms. The one clear opening is the
  // whitewashed water-lily tank with its railed walk and a stepped ghat
  // lined with red flower pots; small whitewashed plant houses stand in
  // clearings. Local +Z runs NNE along the strip (heading 2.88).
  boundsCollider = false;
  const strip = ([
    [23.717837, 90.4193419], [23.7178026, 90.4195143], [23.7177692, 90.4195339], [23.7174688, 90.4197211],
    [23.7171683, 90.419791], [23.7167939, 90.419684], [23.7157676, 90.4193711], [23.715782, 90.4191111],
    [23.7166146, 90.419199], [23.7166261, 90.4190636], [23.7170472, 90.4190596], [23.7171264, 90.4192127],
    [23.717449, 90.419301],
  ] as const).map(([lat, lon]) => toLocal(lat, lon));
  // In the local frame +Z is NNE, so a plan drawn from local (x, z)
  // mirrors; the shape is built in (x, -z) and turned back by rotateX.
  const ground = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(strip.map(([x, z]) => new THREE.Vector2(x, -z)))), lawn);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.12;
  ground.receiveShadow = true;
  group.add(ground);
  // The low whitewashed compound wall.
  addSweptBox(group, [...strip, strip[0]].map(([x, z]) => [x, 2.1, z] as QuadPoint), 0.2, 2.1, whiteStone);
  // The lily tank: whitewashed retaining walls, water, railings, and the ghat.
  const TANK_X = -2;
  const TANK_Z = -14;
  for (const side of [-1, 1]) {
    addBox(group, [27, 0.9, 0.8], [TANK_X, 0.45, TANK_Z + side * 6.6], whiteStone);
    addBox(group, [0.8, 0.9, 12.4], [TANK_X + side * 13.1, 0.45, TANK_Z], whiteStone);
    addBox(group, [26.6, 0.08, 0.08], [TANK_X, 1.9, TANK_Z + side * 7.3], whiteStone);
    addBox(group, [0.08, 0.08, 14.2], [TANK_X + side * 13.8, 1.9, TANK_Z], whiteStone);
  }
  addBox(group, [25.4, 0.1, 11.6], [TANK_X, 0.32, TANK_Z], water);
  addBox(group, [30, 0.06, 18], [TANK_X, 0.14, TANK_Z], paleConcrete);
  for (let step = 0; step < 4; step++) addBox(group, [6, 0.3, 1], [TANK_X + 4, 0.75 + step * 0.3, TANK_Z + 7.4 + step], paleConcrete);
  for (let pot = 0; pot < 6; pot++) {
    addCylinder(group, 0.3, 0.22, 0.5, [TANK_X + 1.2 + (pot % 2) * 5.6, 1.15 + Math.floor(pot / 2) * 0.3, TANK_Z + 7.4 + Math.floor(pot / 2)], monumentRed, 6);
  }
  clearSite(TANK_X, TANK_Z, 17, 11);
  // Whitewashed plant houses (Camellia, Fern, Cactus and Conservatory
  // houses), each in its own clearing.
  for (const [hx, hz, w, d] of [[8, 34, 10, 6], [-14, 58, 8, 6], [-12, -60, 12, 7], [2, -92, 8, 5]] as const) {
    addBox(group, [w, 4, d], [hx, 2, hz], whiteStone);
    addBox(group, [w + 0.6, 0.35, d + 0.6], [hx, 4.15, hz], roofGrey);
    clearSite(hx, hz, w / 2 + 3, d / 2 + 3);
    solidBox(hx, hz, w / 2, d / 2, 4.4);
  }
  perchTarget = [-12, -60];
  // The closed canopy: big old crowns packed wall to wall, and tall palms.
  const rng = seededRandom(70_918);
  const canopyMats = [landmarkCanopy, landmarkCanopy, landmarkLightCanopy, landmarkCanopy, landmarkLightCanopy, landmarkCanopy, landmarkCanopy, landmarkLightCanopy, landmarkCanopy, landmarkKrishnachura];
  const open = (x: number, z: number, r: number) => (
    (Math.abs(x - TANK_X) < 14 + r * 0.5 && Math.abs(z - TANK_Z) < 8 + r * 0.5)
    || [[8, 34], [-14, 58], [-12, -60], [2, -92]].some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 6 + r * 0.6)
  );
  for (let z = -114; z <= 108; z += 10.5) {
    for (let x = -30; x <= 42; x += 10.5) {
      const px = x + (rng() - 0.5) * 6;
      const pz = z + (rng() - 0.5) * 6;
      const radius = 5.4 + rng() * 2.6;
      if (!pointInPolygon(px, pz, strip) || open(px, pz, radius)) continue;
      addLandmarkTree(group, px, pz, radius, 8 + rng() * 5, canopyMats[Math.floor(rng() * canopyMats.length)]);
    }
  }
  for (const [px, pz, h] of [[10, -4, 19], [-14, -28, 17], [16, 70, 18], [-20, 20, 16]] as const) addPalm(group, px, pz, h, 0.04, px);
  // The garden is its own woodland: keep the whole strip free of city
  // blocks and of the generic park trees the DHAKA_PARKS row would add.
  clearSite(-9, -90, 19, 30);
  clearSite(1, -30, 29, 30);
  clearSite(6, 30, 34, 30);
  clearSite(11, 84, 24, 24);
  return { perchTarget, boundsCollider };
}
