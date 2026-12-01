import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildBangladeshBank(ctx: LandmarkBuildContext) {
  const {
    addBox, group, ribbonGlass, sageConcrete, oliveBuff, concrete, roofGrey, addCylinder, accent, bronze, solidBox,
    clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Bangladesh Bank Tower (OSM 498175910): a 46 × 26 m slab, 31 storeys.
  // The long N and S faces are continuous bronze-dark ribbon windows between
  // buff-olive spandrels, finely checkered by dark mullions; the short E and
  // W ends are blank sage concrete; a heavy fascia caps the wings. A solid
  // concrete core spine runs up the middle of the south face and rises two
  // storeys above the roof, carrying two lattice masts. The four-storey
  // podium (OSM 297868959) wraps the tower on the N, E and S; its north
  // front carries a mosaic mural under a deep fascia beam, facing the
  // forecourt sculpture. Heading 0, so local axes are world axes (+Z south).
  const WING = 112;
  const CORE = 118;
  const PODIUM = 16;
  colliderTop = WING;
  perchTarget = [0, 4];
  addBox(group, [44, WING - 2, 25.2], [0, (WING - 2) / 2, 0], ribbonGlass);
  for (const side of [-1, 1]) addBox(group, [1.8, WING, 26], [side * 22.3, WING / 2, 0], sageConcrete);
  for (let y = PODIUM + 1.2; y < WING - 4; y += 3.6) addBox(group, [42.9, 1.65, 26], [0, y, 0], oliveBuff);
  for (let x = -20.5; x <= 20.6; x += 1.5) {
    for (const side of [-1, 1]) addBox(group, [0.16, WING - PODIUM - 4, 0.3], [x, (WING + PODIUM - 4) / 2, side * 13.08], ribbonGlass);
  }
  addBox(group, [46.6, 3.4, 26.6], [0, WING - 1.7, 0], concrete);
  addBox(group, [45, 0.2, 25], [0, WING + 0.05, 0], roofGrey);
  // The core spine on the south face, with its small punched windows.
  addBox(group, [12, CORE, 1.4], [0, CORE / 2, 13.6], concrete);
  addBox(group, [12, CORE - WING, 20], [0, (WING + CORE) / 2, 4], concrete);
  for (let y = PODIUM + 2; y < CORE - 2; y += 3.6) {
    for (const x of [-3.2, 0, 3.2]) addBox(group, [1.1, 1.6, 0.12], [x, y, 14.33], ribbonGlass);
  }
  for (const [mx, mz, mastHeight] of [[-2.6, 0, 17], [3, 8, 12]] as const) {
    addCylinder(group, 0.16, 0.3, mastHeight, [mx, CORE + mastHeight / 2, mz], roofGrey, 4);
    for (let arm = 0; arm < 3; arm++) addBox(group, [2.6, 0.12, 0.12], [mx, CORE + mastHeight * (0.5 + arm * 0.18), mz], roofGrey);
  }
  // Podium, re-centred from OSM 297868959 (local x = east, z = south).
  const podiumShape = new THREE.Shape();
  const podiumOutline: Array<[number, number]> = [
    [26.8, 15.9], [15.9, 59.8], [-19.4, 58.7], [-19.1, 51.4], [-17.7, 13.3], [23.4, 13], [23.2, -13.4],
    [-16.6, -13.2], [-16.3, -23.2], [-2.9, -22.6], [37.7, -20.8],
  ];
  podiumOutline.forEach(([x, z], index) => (index ? podiumShape.lineTo(x, -z) : podiumShape.moveTo(x, -z)));
  const podiumGeometry = new THREE.ExtrudeGeometry(podiumShape, { depth: PODIUM, bevelEnabled: false, curveSegments: 1 });
  podiumGeometry.rotateX(-Math.PI / 2);
  const podium = new THREE.Mesh(podiumGeometry, concrete);
  group.add(podium);
  // Recessed glazed ground floor, the mural frieze and the fascia beam on
  // the north front (edge from (-16.3, -23.2) to (37.7, -20.8)).
  const front = new THREE.Group();
  front.position.set(10.7, 0, -22);
  front.rotation.y = -Math.atan2(2.4, 54);
  group.add(front);
  addBox(front, [53.6, 4.6, 0.3], [0, 2.3, -0.12], ribbonGlass);
  addBox(front, [53, 5.4, 0.2], [0, 7.8, -0.08], accent);
  addBox(front, [55, 3.4, 3.2], [0, PODIUM - 1.7, -1.4], concrete);
  addBox(group, [30, 0.15, 34], [-1.5, PODIUM + 0.05, 38], roofGrey);
  // Forecourt sculpture: two raised steel arms round a sphere.
  for (const side of [-1, 1]) {
    const arm = addBox(group, [1.4, 9, 1.4], [8 + side * 1.6, 4.5, -36], bronze);
    arm.rotation.z = side * -0.38;
  }
  const orb = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), bronze);
  orb.position.set(8, 9.4, -36);
  group.add(orb);
  solidBox(0, 4.5, 7, 10.5, CORE);
  // The podium as boxes that follow podiumOutline (heading 0, so local
  // boxes are world boxes): the south block, the east arm in two steps
  // under its slanted edge, and the north front.
  solidBox(3.7, 36.4, 23.1, 23.4, PODIUM);
  solidBox(30.45, -12, 7.25, 9, PODIUM);
  solidBox(27.75, 6.5, 4.55, 9.5, PODIUM);
  solidBox(10.7, -19.6, 27.6, 6.4, PODIUM);
  clearSite(10, 16, 36, 46);
  return { colliderTop, perchTarget };
}
