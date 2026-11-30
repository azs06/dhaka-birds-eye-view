import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildSupremeCourt(ctx: LandmarkBuildContext) {
  const {
    addBox, group, whiteStone, paleConcrete, solidBox, pointedArch, rectPane, archDark, addCylinder, addLathe,
    domeProfile, addFinial, addChhatri, solid, tileRoof, lawn, water, seatGreen, addCone, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Supreme Court of Bangladesh (OSM relation 15508050): a brilliant
  // white two-storey courtyard block round a square lawn, with Mughal
  // cusped-arch verandahs on the first floor of every outer face. Over
  // the middle of the east wing a projecting entrance tower with a deep
  // flat cornice carries a square drum stage, four small chhatris and the
  // big white bulbous dome (36 m). A red-roofed apse juts into the court
  // behind it, and the round lotus fountain lies 45 m in front. Local +Z
  // faces east (81°); +X runs along the long axis to the north (351°).
  boundsCollider = false;
  const EAVE = 14;
  // [x0, x1, z0, z1] of each wing, from the OSM outer ring and court.
  const wings: Array<[number, number, number, number]> = [
    [-60, 61, 36, 57],
    [-58, 58, -59, -42],
    [38, 58, -42, 36],
    [-57, -40, -42, 36],
  ];
  for (const [x0, x1, z0, z1] of wings) {
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    addBox(group, [x1 - x0, EAVE, z1 - z0], [cx, EAVE / 2, cz], whiteStone);
    addBox(group, [x1 - x0 + 1.6, 0.7, z1 - z0 + 1.6], [cx, EAVE + 0.1, cz], whiteStone);
    addBox(group, [x1 - x0 - 1, 0.1, z1 - z0 - 1], [cx, EAVE + 0.5, cz], paleConcrete).castShadow = false;
    addBox(group, [x1 - x0 + 0.8, 0.45, z1 - z0 + 0.8], [cx, 6.3, cz], whiteStone);
    solidBox(cx, cz, (x1 - x0) / 2, (z1 - z0) / 2, EAVE + 0.6);
  }
  // Corner pavilions, a storey's parapet higher.
  for (const sx of [-1, 1]) {
    for (const [z0, z1] of [[-50, -26], [34, 57]] as const) {
      addBox(group, [9, EAVE + 1.8, z1 - z0], [sx * 62.5, (EAVE + 1.8) / 2, (z0 + z1) / 2], whiteStone);
      addBox(group, [10.2, 0.7, z1 - z0 + 1.2], [sx * 62.5, EAVE + 2, (z0 + z1) / 2], whiteStone);
      solidBox(sx * 62.5, (z0 + z1) / 2, 4.5, (z1 - z0) / 2, EAVE + 2.4);
    }
  }
  // First-floor verandahs of cusped (pointed) arches, and small lattice
  // windows below, on every outer face. Each run is [x0, z0, x1, z1].
  const cusp = pointedArch(2.4, 4.2);
  const lattice = rectPane(1.1, 1.3);
  const runs: Array<[number, number, number, number]> = [
    [-58, 57, -14, 57], [14, 57, 58, 57],
    [-58, -59, 58, -59],
    [58, -24, 58, 32], [-57, -24, -57, 32],
  ];
  for (const [x0, z0, x1, z1] of runs) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const dx = (x1 - x0) / length;
    const dz = (z1 - z0) / length;
    // Outward normal: away from the court centre.
    let nx = dz;
    let nz = -dx;
    if (nx * (x0 + x1) + nz * (z0 + z1) < 0) {
      nx = -nx;
      nz = -nz;
    }
    // The side runs stand on the end pavilions' inner wall line.
    const face = Math.abs(nx) > 0.5 ? (nx > 0 ? 58 : -57) : 0;
    const count = Math.floor(length / 3.6);
    for (let index = 0; index < count; index++) {
      const along = (index + 0.5) * (length / count);
      const px = face || x0 + dx * along;
      const pz = z0 + dz * along;
      for (const [geometry, y] of [[cusp, 7.2], [lattice, 2.6]] as const) {
        const mesh = new THREE.Mesh(geometry, archDark);
        mesh.position.set(px + nx * 0.06, y, pz + nz * 0.06);
        mesh.rotation.y = Math.atan2(nx, nz);
        group.add(mesh);
      }
    }
  }
  // The entrance tower: a deep flat cornice at 20 m, a square drum stage,
  // four chhatris, a ribbed drum and the bulbous white dome.
  addBox(group, [26, 20, 12], [0, 10, 57], whiteStone);
  addBox(group, [30, 1.1, 16], [0, 20.3, 57.4], whiteStone);
  addBox(group, [27, 0.8, 13], [0, 21.2, 57.2], whiteStone);
  addBox(group, [8, 9, 0.3], [0, 10.5, 63.1], archDark);
  for (const x of [-3, -1, 1, 3]) addCylinder(group, 0.38, 0.42, 8, [x, 10.8, 63.6], whiteStone, 8);
  addBox(group, [10, 0.6, 2], [0, 6.5, 63.6], whiteStone);
  const gate = new THREE.Mesh(pointedArch(7, 5.4), archDark);
  gate.position.set(0, 0, 63.07);
  group.add(gate);
  addBox(group, [14, 4.6, 14], [0, 23.9, 56], whiteStone);
  addBox(group, [15, 0.6, 15], [0, 26.4, 56], whiteStone);
  addCylinder(group, 6.1, 6.3, 2.6, [0, 28, 56], whiteStone, 24);
  addCylinder(group, 6.6, 6.6, 0.5, [0, 29.4, 56], whiteStone, 24);
  addLathe(group, domeProfile(6.4, 6.8, 0.1, 12), 24, [0, 29.6, 56], whiteStone);
  addFinial(group, [0, 36.1, 56], 0.9, whiteStone);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addChhatri(group, [sx * 6.6, 26.7, 56 + sz * 6.6], 2.4, whiteStone, whiteStone);
  solid(0, 57, 13, 21.6);
  solid(0, 56, 7, 38);
  // The red-roofed apse behind the entrance, and the inner court lawn.
  addBox(group, [29, 10, 10], [0, 5, 31], whiteStone);
  addCylinder(group, 14.5, 14.5, 10, [0, 5, 26], whiteStone, 24);
  addCylinder(group, 15, 13.5, 1.6, [0, 10.8, 26], tileRoof, 24);
  addBox(group, [77, 0.12, 77], [-1, 0.06, -3], lawn).castShadow = false;
  // The forecourt and the round lotus fountain: the pool is drawn from
  // the map's water (OSM 982460216), redrawn here above the paving; a kerb of white posts rings it, and
  // lotus buds and flowers stand on green stalks in the water.
  addBox(group, [60, 0.1, 50], [0, 0.05, 88], paleConcrete).castShadow = false;
  addCylinder(group, 12.7, 12.7, 0.1, [0, 0.13, 92], water, 32).castShadow = false;
  addLathe(group, [[13.2, -0.3], [13.2, 1.1], [12.6, 1.1], [12.6, -0.3]], 40, [0, 0, 92], whiteStone);
  for (let index = 0; index < 22; index++) {
    const angle = index * 2.4;
    const radius = 3 + (index % 5) * 2;
    const lx = Math.sin(angle) * radius;
    const lz = 92 + Math.cos(angle) * radius;
    const h = 1.4 + (index % 3) * 0.5;
    addCylinder(group, 0.08, 0.08, h + 0.5, [lx, h / 2 - 0.2, lz], seatGreen, 4);
    addCone(group, 0.6, 0.9, [lx, h + 0.4, lz], index % 2 ? seatGreen : whiteStone, 6);
  }
  clearSite(0, -1, 70, 64);
  clearSite(0, 88, 32, 26);
  perchTarget = [0, 56];
  return { perchTarget, boundsCollider };
}
