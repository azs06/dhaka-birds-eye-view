import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildShishuPark(ctx: LandmarkBuildContext) {
  const {
    addBox, group, paleConcrete, whiteStone, packedEarth, addSweptBox, addCylinder, lawn, plazaBrick, carnivalBlue,
    solidBox, cream, seatGreen, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Shaheed Zia Shishu Park, Shahbag: closed since 2019 and being rebuilt.
  // Inside green hoarding, a wide pale concrete promenade runs N–S between
  // bare parterres, sweeping out at its north end in a curved band to two
  // round plazas, with two more plazas at its south end; the old round
  // brick plaza survives under the trees to the west, and site sheds line
  // the east side. Local axes are world axes (heading 0).
  boundsCollider = false;
  const SPINE_X = 9;
  addBox(group, [32, 0.3, 186], [SPINE_X, 0.15, 0], paleConcrete);
  addBox(group, [10, 0.08, 186], [SPINE_X, 0.34, 0], whiteStone);
  for (const z of [-60, -20, 20, 60]) addBox(group, [32.4, 0.06, 1], [SPINE_X, 0.33, z], whiteStone);
  // Bare earth parterres either side of the spine.
  addBox(group, [26, 0.22, 48], [41, 0.11, -50], packedEarth);
  addBox(group, [26, 0.22, 62], [41, 0.11, 22], packedEarth);
  addBox(group, [18, 0.22, 58], [-19, 0.11, 18], packedEarth);
  // The curved north band and its round plazas, and the two south plazas.
  addSweptBox(group, [[-54, 0.3, -96], [-40, 0.3, -94], [-22, 0.3, -92], [-4, 0.3, -91], [26, 0.3, -91], [50, 0.3, -90]], 7, 0.3, paleConcrete);
  addSweptBox(group, [[-8, 0.3, 84], [-8, 0.3, 72]], 6, 0.3, paleConcrete);
  addSweptBox(group, [[26, 0.3, 84], [44, 0.3, 74], [56, 0.3, 66]], 6, 0.3, paleConcrete);
  for (const [px, pz] of [[-58, -98], [54, -90], [-8, 62], [56, 60]] as const) {
    addCylinder(group, 10.5, 10.5, 0.36, [px, 0.18, pz], paleConcrete, 24);
    addCylinder(group, 8.4, 8.4, 0.1, [px, 0.4, pz], whiteStone, 24);
    addCylinder(group, 3.2, 3.4, 0.7, [px, 0.5, pz], lawn, 12);
  }
  // The old round brick plaza in the wooded west.
  addCylinder(group, 14, 14, 0.3, [-54, 0.15, -69], plazaBrick, 24);
  addCylinder(group, 6, 6, 0.9, [-54, 0.45, -69], carnivalBlue, 16);
  // Site sheds and the site office along the east side.
  for (const [sx, sz, len] of [[72, -52, 24], [74, -16, 18], [70, 18, 26]] as const) {
    addBox(group, [9, 3.6, len], [sx, 1.8, sz], whiteStone);
    addBox(group, [9.8, 0.3, len + 0.8], [sx, 3.75, sz], carnivalBlue);
    solidBox(sx, sz, 5, len / 2, 4);
  }
  addBox(group, [12, 7, 9], [62, 3.5, 44], cream);
  addBox(group, [12.8, 0.4, 9.8], [62, 7.2, 44], carnivalBlue);
  solidBox(62, 44, 6.4, 4.9, 7.4);
  perchTarget = [62, 44];
  // Green corrugated hoarding round the site, just inside the park lawn
  // and pulled back from the road along its NE edge.
  const ROAD_A = [-40, -137] as const;
  const ROAD_B = [162, -33] as const;
  const roadLength = Math.hypot(ROAD_B[0] - ROAD_A[0], ROAD_B[1] - ROAD_A[1]);
  const inX = -(ROAD_B[1] - ROAD_A[1]) / roadLength;
  const inZ = (ROAD_B[0] - ROAD_A[0]) / roadLength;
  const hoarding: QuadPoint[] = [];
  for (let step = 0; step <= 40; step++) {
    const angle = (step / 40) * Math.PI * 2;
    let hx = Math.cos(angle) * 170;
    let hz = Math.sin(angle) * 116;
    const inside = (hx - ROAD_A[0]) * inX + (hz - ROAD_A[1]) * inZ;
    if (inside < -6) {
      hx += inX * (-6 - inside);
      hz += inZ * (-6 - inside);
    }
    hoarding.push([hx, 2.4, hz]);
  }
  addSweptBox(group, hoarding, 0.12, 2.4, seatGreen);
  // Keep the paving and the plazas clear of park trees.
  clearSite(SPINE_X, 0, 17, 94);
  clearSite(-4, -94, 66, 14);
  clearSite(24, 66, 42, 18);
  clearSite(-54, -69, 15, 15);
  clearSite(41, -14, 14, 62);
  clearSite(-19, 18, 10, 30);
  return { perchTarget, boundsCollider };
}
