import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildNovoTheatre(ctx: LandmarkBuildContext) {
  const {
    group, whiteStone, addBox, ribbonGlass, addCylinder, silverPanel, addLathe, skyGlass, addArcSlab, paleConcrete,
    plazaBrick, water, lawn, solid, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  // Bangabandhu Sheikh Mujibur Rahman Novo Theatre (planetarium, Bijoy
  // Sarani): a 34 m pale sky-blue geodesic glass dome rising from plaza
  // level behind a grand stair, ringed on its front half by a white steel
  // space-frame. Two white wings flank it, their deep roof slabs carried on
  // rows of tall silver columns along the slanted fronts; the east wing's
  // roof tilts up into a sharp prow. A red-brick forecourt with two long
  // reflecting pools runs north to the road. Local +Z is north (the front),
  // local +X is west. Plan from OSM 264634214 (dome-centred metres).
  const PODIUM = 11;
  colliderTop = PODIUM;
  // Podium wings, with the dome's front bulge cut back so the glass shows
  // down to the stair landing.
  const outline: Array<[number, number]> = [
    [-39, 1], [-42, -2], [-43, -4], [-41, -8], [-39, -9], [-38, -31], [-33, -34], [-16, -34], [-32, -50],
    [-23, -59], [26, -57], [35, -47], [19, -32], [35, -32], [40, -28], [39, -6], [42, -4], [43, 0],
    [39, 3], [38, 25], [19, 6], [16, 3], [-18, 3], [-21, 5], [-40, 23],
  ];
  const podiumShape = new THREE.Shape();
  outline.forEach(([x, z], index) => (index ? podiumShape.lineTo(x, -z) : podiumShape.moveTo(x, -z)));
  const podiumGeometry = new THREE.ExtrudeGeometry(podiumShape, { depth: PODIUM, bevelEnabled: false, curveSegments: 1 });
  podiumGeometry.rotateX(-Math.PI / 2);
  group.add(new THREE.Mesh(podiumGeometry, whiteStone));
  // Curtain glass on the slanted wing fronts, set behind the colonnades.
  for (const side of [-1, 1]) {
    // Each wing front runs from beside the dome out to the wing's prow
    // corner; the group's +Z is the outward face, toward the forecourt.
    const front = new THREE.Group();
    const length = Math.hypot(19, 19);
    front.position.set(side * 29, 0, 14.5);
    front.rotation.y = (-side * Math.PI) / 4;
    group.add(front);
    addBox(front, [length - 3, PODIUM - 2.5, 0.3], [0, (PODIUM - 2.5) / 2 + 1.5, 0.2], ribbonGlass);
    for (let column = 0; column < 7; column++) {
      const along = -length / 2 + 2 + (column * (length - 4)) / 6;
      addCylinder(front, 0.8, 0.8, 13.2, [along, 6.6, 5.2], silverPanel, 10);
    }
    // Deep roof slab cantilevered past the colonnade. On the east wing
    // (side -1, outer end toward front-local -X) the outer 16 m tilts up
    // into the wedge prow.
    const roof = new THREE.Group();
    roof.position.set(0, 13.6, -6);
    front.add(roof);
    if (side > 0) {
      addBox(roof, [length + 10, 1.1, 30], [0, 0, 0], whiteStone);
    } else {
      const flat = length + 10 - 16;
      addBox(roof, [flat, 1.1, 30], [(length + 10) / 2 - flat / 2, 0, 0], whiteStone);
      const wedge = addBox(roof, [16.4, 1.1, 30], [-(length + 10) / 2 + 8, 2.75, 0], whiteStone);
      wedge.rotation.z = -0.35;
    }
  }
  // The dome: 0.8 of a sphere (r 17, centre 14 m up) faceted like the
  // geodesic glass, springing from the stair landing.
  const domeProfileGeo: Array<[number, number]> = [];
  for (let step = 0; step <= 9; step++) {
    const angle = -0.63 + (step / 9) * (Math.PI / 2 + 0.63);
    domeProfileGeo.push([Math.max(0.01, 17 * Math.cos(angle)), 17 * Math.sin(angle)]);
  }
  addLathe(group, domeProfileGeo, 18, [0, 14, 0], skyGlass, true);
  addCylinder(group, 1.2, 1.2, 0.6, [0, 31.2, 0], whiteStone, 8);
  // White space-frame ring round the front 200°, on slim columns.
  addArcSlab(group, 18, 22, -1.75, 3.5, 15.4, 1.2, whiteStone, 20);
  for (let column = 0; column < 7; column++) {
    const theta = -1.6 + (column * 3.2) / 6;
    addCylinder(group, 0.5, 0.5, 15.4, [Math.sin(theta) * 20, 7.7, Math.cos(theta) * 20], silverPanel, 6);
  }
  // Stair landing under the dome and the grand stair down to the plaza.
  addBox(group, [42, 4, 14], [0, 2, 10], paleConcrete);
  for (let step = 0; step < 10; step++) {
    const stepTop = 4 - (step + 1) * 0.4;
    addBox(group, [42, stepTop + 0.02, 1.3], [0, (stepTop + 0.02) / 2, 17.65 + step * 1.3], paleConcrete);
  }
  // Forecourt: red brick paving, two long pools in brick rims, lawn strips.
  addBox(group, [96, 0.12, 52], [0, 0.06, 56], plazaBrick).castShadow = false;
  for (const side of [-1, 1]) {
    addBox(group, [30, 0.5, 9], [side * 22, 0.25, 46], plazaBrick);
    addBox(group, [28.6, 0.12, 7.6], [side * 22, 0.48, 46], water);
    addBox(group, [36, 0.3, 6], [side * 27, 0.15, 74], lawn);
  }
  solid(0, 0, 14, 31.5);
  solid(-14, -46, 14, PODIUM);
  solid(14, -46, 14, PODIUM);
  clearSite(0, 12, 58, 72);
  return { colliderTop };
}
