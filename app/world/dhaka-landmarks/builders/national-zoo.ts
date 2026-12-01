import * as THREE from "three";
import { LANDMARK_CLEARING_TOP } from "../../colliders";
import type { LandmarkBuildContext } from "../context";

export function buildNationalZoo(ctx: LandmarkBuildContext) {
  const {
    landmark, group, cosH, sinH, colliders, addBox, paleConcrete, terracotta, carnivalBlue, solid, landmarkBark,
    recess, roofGrey, packedEarth, treeCrownGeo, landmarkCanopy, addCylinder,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Bangladesh National Zoo (Mirpur, 186.6 acres): a woodland 1.3 km
  // long between its North and South lakes (both already map water). The
  // main gate on the east is four light grey concrete pylons stepping up
  // from 8 to 13 m, banded blue and terracotta on their edges, with brown
  // sign panels between them. Inside, a paved loop path runs past rows of
  // low cage sheds, earth paddocks and the big netted walk-in aviary,
  // under dense tree canopy. Positions are OSM (relation/ways in zoo
  // dumps), in metres east (e) and north (n) of this landmark's point,
  // authored in a world-axis child group so (e, n) map to (x, -z).
  boundsCollider = false;
  const site = new THREE.Group();
  site.rotation.y = -landmark.heading;
  group.add(site);
  const plan = (e: number, n: number): [number, number] => [e * cosH + n * sinH, e * sinH - n * cosH];
  const worldBox = (e0: number, e1: number, n0: number, n1: number, boxTop: number) => {
    colliders.push({
      x: group.position.x + (e0 + e1) / 2,
      z: group.position.z - (n0 + n1) / 2,
      halfWidth: (e1 - e0) / 2,
      halfDepth: (n1 - n0) / 2,
      top: boxTop,
    });
  };
  // Ground-level work sits just above the park turf (world y ≈ 0.25).
  const GROUND = -0.55;
  // The main gate (OSM node 1813542591), facing east onto Zoo Road. From
  // outside the pylons rise left (south) to right (north).
  const GATE_E = 9;
  const GATE_N = -116;
  const pylons: Array<[number, number]> = [[-13.5, 8], [-4.5, 9.7], [4.5, 11.3], [13.5, 13]];
  pylons.forEach(([offset, height], index) => {
    const z = -(GATE_N + offset);
    addBox(site, [2.6, height, 2.2], [GATE_E, height / 2, z], paleConcrete);
    for (const face of [-1, 1]) {
      for (let band = 0; band * 1.6 < height - 0.4; band++) {
        const bandHeight = Math.min(1.6, height - band * 1.6);
        addBox(site, [0.08, bandHeight, 0.75], [GATE_E + face * 1.33, band * 1.6 + bandHeight / 2, z + 0.72], band % 2 ? terracotta : carnivalBlue);
      }
    }
    solid(...plan(GATE_E, GATE_N + offset), 1.4, height);
    if (index === pylons.length - 1) return;
    const [nextOffset] = pylons[index + 1];
    addBox(site, [0.5, 1.8, nextOffset - offset - 2.2], [GATE_E, height - 1.4, -(GATE_N + (offset + nextOffset) / 2)], landmarkBark);
  });
  // Forecourt to the end of Zoo Road, ticket kiosks and brick counters.
  addBox(site, [34, 0.2, 44], [GATE_E + 17, GROUND, -GATE_N], paleConcrete).castShadow = false;
  for (const offset of [-19, 19]) addBox(site, [5, 3.2, 4], [GATE_E + 3, 1.6, -(GATE_N + offset)], paleConcrete);
  addBox(site, [4, 3, 12], [GATE_E + 14, 1.5, -(GATE_N + 30)], terracotta);
  // The paved paths: the entry walk and the great loop (OSM 39760229, 34228796).
  const path = (points: Array<[number, number]>, width: number) => {
    for (let index = 1; index < points.length; index++) {
      const [e1, n1] = points[index - 1];
      const [e2, n2] = points[index];
      const length = Math.hypot(e2 - e1, n2 - n1);
      if (length < 0.5) continue;
      const strip = addBox(site, [length + width * 0.6, 0.2, width], [(e1 + e2) / 2, GROUND + 0.02 * (index % 2), -(n1 + n2) / 2], paleConcrete);
      strip.rotation.y = Math.atan2(n2 - n1, e2 - e1);
      strip.castShadow = false;
    }
  };
  path([[GATE_E, GATE_N], [-20, -127], [-41, -122], [-68, -114], [-85, -107], [-100, -99], [-107, -90]], 6);
  path([
    [-476, -68], [-478, -40], [-475, -22], [-471, -13], [-465, -1], [-452, 13], [-432, 27], [-417, 38], [-397, 45],
    [-362, 45], [-341, 38], [-317, 31], [-273, 31], [-249, 38], [-228, 51], [-201, 62], [-186, 77], [-175, 103],
    [-159, 129], [-142, 151], [-133, 170], [-114, 194], [-102, 201], [-82, 207], [-53, 207], [-26, 203], [-11, 192],
    [5, 175], [7, 159], [5, 140], [2, 105], [-2, 81], [-11, 39], [-21, 12], [-33, -19], [-54, -45], [-79, -68],
    [-107, -90], [-135, -106], [-170, -127], [-193, -132], [-222, -143], [-242, -152], [-273, -155], [-290, -166],
    [-304, -184], [-315, -212], [-325, -236], [-330, -256], [-330, -323], [-325, -344], [-317, -370], [-306, -407],
    [-292, -447], [-289, -474], [-289, -537], [-297, -568], [-312, -589], [-336, -606], [-385, -609], [-417, -596],
    [-435, -583], [-444, -572], [-457, -546], [-455, -511], [-455, -383], [-450, -353], [-446, -311], [-446, -227],
    [-448, -195], [-457, -158], [-465, -124], [-476, -68],
  ], 5);
  // Enclosures (OSM bounds e0, e1, n0, n1): sheds with dark mesh fronts
  // under grey roofs, earth paddocks with a low wall and a keeper's shed.
  const enclosures: Array<[number, number, number, number, "shed" | "paddock"]> = [
    [-305, -273, -439, -408, "shed"], [-284, -254, -452, -431, "shed"], [-275, -221, 87, 141, "paddock"],
    [-66, -18, 18, 44, "shed"], [-63, -34, 53, 74, "shed"], [-438, -300, -578, -515, "paddock"],
    [-487, -461, -131, -60, "paddock"], [-35, 20, 510, 605, "paddock"], [-310, -275, 74, 97, "shed"],
    [-443, -416, 28, 55, "shed"], [-467, -445, 19, 35, "shed"], [-475, -457, -8, 17, "shed"],
    [-388, -336, -384, -248, "paddock"], [-468, -335, -243, -207, "paddock"], [5, 71, 65, 213, "paddock"],
    [-242, -194, 156, 233, "paddock"], [-35, -20, 53, 75, "shed"],
  ];
  for (const [e0, e1, n0, n1, type] of enclosures) {
    const ce = (e0 + e1) / 2;
    const cn = (n0 + n1) / 2;
    const w = e1 - e0;
    const d = n1 - n0;
    if (type === "shed") {
      addBox(site, [w - 3, 3.6, d - 3], [ce, 1.8, -cn], recess);
      addBox(site, [w - 1.6, 0.4, d - 1.6], [ce, 3.8, -cn], roofGrey);
      continue;
    }
    addBox(site, [w, 0.2, d], [ce, GROUND + 0.05, -cn], packedEarth).castShadow = false;
    for (const [we, wn, ww, wd] of [[ce, n0, w, 0.6], [ce, n1, w, 0.6], [e0, cn, 0.6, d], [e1, cn, 0.6, d]] as const) {
      addBox(site, [ww, 1.4, wd], [we, 0.15, -wn], roofGrey);
    }
    addBox(site, [Math.min(14, w * 0.4), 4, 8], [e0 + Math.min(14, w * 0.4) / 2 + 2, 2, -(n1 - 6)], recess);
    addBox(site, [Math.min(14, w * 0.4) + 1.2, 0.4, 9.2], [e0 + Math.min(14, w * 0.4) / 2 + 2, 4.2, -(n1 - 6)], roofGrey);
  }
  // The netted walk-in aviary (Birds Cage, OSM 207546840): tall posts and
  // a roof net of dark steel over an 88 × 62 m bay.
  const AVIARY: [number, number, number, number] = [-408, -320, 24, 86];
  const AVIARY_TOP = 9.5;
  for (let e = AVIARY[0]; e <= AVIARY[1] + 0.1; e += 11) {
    addBox(site, [0.25, 0.25, AVIARY[3] - AVIARY[2]], [e, AVIARY_TOP, -(AVIARY[2] + AVIARY[3]) / 2], recess);
    for (const n of [AVIARY[2], AVIARY[3]]) addBox(site, [0.5, AVIARY_TOP, 0.5], [e, AVIARY_TOP / 2, -n], recess);
  }
  for (let n = AVIARY[2]; n <= AVIARY[3] + 0.1; n += 7.75) {
    addBox(site, [AVIARY[1] - AVIARY[0], 0.25, 0.25], [(AVIARY[0] + AVIARY[1]) / 2, AVIARY_TOP, -n], recess);
    for (const e of [AVIARY[0], AVIARY[1]]) addBox(site, [0.5, AVIARY_TOP, 0.5], [e, AVIARY_TOP / 2, -n], recess);
  }
  for (const [e, n] of [[-385, 40], [-352, 70], [-340, 38]] as const) {
    const crown = new THREE.Mesh(treeCrownGeo, landmarkCanopy);
    crown.position.set(e, 5.5, -n);
    crown.scale.set(6, 4, 6);
    site.add(crown);
  }
  worldBox(AVIARY[0], AVIARY[1], AVIARY[2], AVIARY[3], AVIARY_TOP + group.position.y);
  // Dense canopy: clumps of crowns placed clear of the lakes, the paths
  // and the enclosures (offline from the OSM lake and path geometry).
  const clumps: Array<[number, number, number]> = [
    [-453, -21, 9], [-249, -538, 9], [-170, -152, 14], [-327, -450, 10], [-8, 241, 10], [-257, 273, 10], [-219, -574, 12],
    [-169, -82, 13], [-37, -284, 11], [-393, -482, 9], [-66, -467, 10], [-259, -197, 13], [37, -442, 10], [-148, 178, 9],
    [-429, 128, 9], [-403, -500, 11], [-231, -49, 9], [-33, -430, 9], [33, 3, 10], [-60, -231, 10], [-82, -352, 12],
    [-439, 159, 14], [-59, 265, 11], [-35, -371, 10], [-344, -126, 10], [11, -203, 11], [15, -28, 12], [-391, -61, 13],
    [-182, -235, 12], [-64, -21, 12], [-151, -23, 12], [-27, -458, 10], [4, -438, 13], [42, -361, 14], [-268, -45, 14],
    [-204, -220, 10], [-183, -100, 9], [-428, -307, 9], [-60, -301, 10], [-344, -444, 14], [-174, 206, 9], [-139, 326, 9],
    [-238, -220, 12], [20, -304, 10], [-327, -30, 10], [-296, -599, 10], [24, -495, 13], [-249, -36, 13], [-271, -22, 12],
    [50, -216, 13], [-100, 130, 11], [45, 26, 10], [41, -255, 11], [-226, -27, 10], [-436, -149, 9], [-473, -261, 10],
    [-166, 4, 13], [-127, 225, 13], [-273, -235, 14], [-114, -43, 9], [-83, -322, 9], [-216, -169, 11], [-112, 285, 12],
    [-232, -70, 10], [2, -385, 14], [-408, -2, 14], [-217, -88, 11], [-28, -478, 14], [-164, -194, 11], [-382, -179, 14],
    [20, -470, 11], [47, -313, 12],
  ];
  clumps.forEach(([e, n, spread], index) => {
    // Spread out past the placement radius so neighbouring crowns knit.
    const radius = spread * 1.3;
    const crown = new THREE.Mesh(treeCrownGeo, landmarkCanopy);
    const lift = 6 + (index % 4) * 1.4;
    crown.position.set(e, lift + radius * 0.42, -n);
    crown.scale.set(radius, radius * 0.62, radius * (0.85 + (index % 3) * 0.1));
    crown.rotation.y = index * 0.7;
    site.add(crown);
    addCylinder(site, 0.6, 0.9, lift + 1, [e, (lift + 1) / 2 + GROUND, -n], landmarkBark, 5);
  });
  // Keep the gate forecourt clear.
  colliders.push({
    x: group.position.x + GATE_E + 18,
    z: group.position.z - GATE_N,
    halfWidth: 24,
    halfDepth: 30,
    top: LANDMARK_CLEARING_TOP,
  });
  perchTarget = plan(GATE_E, GATE_N + 13.5);
  return { perchTarget, boundsCollider };
}
