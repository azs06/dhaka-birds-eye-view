import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildBaitulMukarram(ctx: LandmarkBuildContext) {
  const {
    anchor, addBays, group, walls, roundArch, archDark, slab, cream, canopyBeige, frame, addBox, recess, roofGrey,
    addLathe, domeProfile, atriumGlass, pointedArch, tealArch, addCylinder, addFinial, pink, solid,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  // The national mosque: a hollow cream cube after the Kaaba (≈ 32 × 37 m,
  // 35 m tall, three thin black bands near the top, a blue-glass box on its
  // roof) at the west end of the site, a trapezoidal triple-arched portal on
  // its east face, and east of it the marble prayer deck, now under a broad
  // beige steel canopy with rows of dark vents. The minaret stands north.
  const HALL = 186664126;
  const mass = anchor(HALL);
  if (mass) {
    const H = mass.height;
    addBays(group, walls(HALL), {
      bay: 3.4, minEdge: 14, margin: 3,
      storeys: [{ y: 3.6, opening: roundArch(1, 7.6) }],
      opening: archDark,
    });
    slab(HALL, 0, 1.6, 1.012, cream);
    slab(HALL, H - 1.2, 1.6, 1.01, cream);
    slab(HALL, H + 0.4, 0.12, 0.985, canopyBeige);
    // Frame axes: local +Z is east (the front), local +X is north.
    const hall = frame(HALL, [1, 0]);
    if (hall) {
      const { g, hz } = hall;
      // Canopy vents: four east-west rows of slots over the deck.
      for (const row of [29.4, 9.2, -8.4, -28]) {
        for (let slot = 0; slot < 13; slot++) addBox(g, [2.8, 0.12, 0.9], [row, H + 0.58, -18 + slot * 5.6], recess);
      }
      // The cube, built as four walls round its open light-well so the
      // galleried court reads from above.
      const NS = 37;
      const EW = 32.6;
      const CX = 5.5;
      // West face stands 0.4 m proud of the footprint's west wall.
      const CZ = -hz + EW / 2 - 0.4;
      const TOP = 35;
      const WELL_NS = 21;
      const WELL_EW = 17;
      const sideNS = (NS - WELL_NS) / 2;
      const sideEW = (EW - WELL_EW) / 2;
      for (const s of [-1, 1]) {
        addBox(g, [sideNS, TOP, EW], [CX + s * (NS - sideNS) / 2, TOP / 2, CZ], cream);
        addBox(g, [WELL_NS, TOP, sideEW], [CX, TOP / 2, CZ + s * (EW - sideEW) / 2], cream);
        addBox(g, [sideNS + 0.3, 0.12, EW + 0.3], [CX + s * (NS - sideNS) / 2, TOP + 0.06, CZ], roofGrey);
        addBox(g, [WELL_NS - 0.1, 0.12, sideEW + 0.3], [CX, TOP + 0.06, CZ + s * (EW - sideEW) / 2], roofGrey);
      }
      // Court floor deep in the well, with its low shallow dome.
      addBox(g, [WELL_NS, 0.6, WELL_EW], [CX, 22, CZ], cream);
      addLathe(g, domeProfile(5.5, 2.2, 0, 8), 16, [CX, 22.3, CZ], cream);
      // Three thin black bands round the outside near the top.
      for (const y of [26.9, 28.9, 30.7]) {
        for (const s of [-1, 1]) {
          addBox(g, [0.3, 0.5, EW + 0.6], [CX + s * (NS / 2 + 0.15), y, CZ], recess);
          addBox(g, [NS + 0.6, 0.5, 0.3], [CX, y, CZ + s * (EW / 2 + 0.15)], recess);
        }
      }
      // Blue-glass rooftop box on the west rim.
      addBox(g, [10, 5, 6.6], [CX - 2, TOP + 2.5, CZ - (EW - sideEW) / 2], atriumGlass);
      // Trapezoidal frontispiece on the east face: three pointed arches with
      // deep teal interiors, the centre one taller.
      const portal = new THREE.Group();
      portal.position.set(CX, 6, CZ + EW / 2);
      g.add(portal);
      const front = new THREE.Shape();
      front.moveTo(-8, 0);
      front.lineTo(8, 0);
      front.lineTo(6.5, 14);
      front.lineTo(-6.5, 14);
      front.lineTo(-8, 0);
      const frontMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(front, { depth: 3, bevelEnabled: false, curveSegments: 1 }), cream);
      portal.add(frontMesh);
      for (const [offset, archWidth, archHeight] of [[-4.6, 3.6, 8], [0, 5, 11], [4.6, 3.6, 8]] as const) {
        const arch = new THREE.Mesh(pointedArch(archWidth, archHeight), tealArch);
        arch.position.set(offset, 0.2, 3.06);
        portal.add(arch);
      }
      for (const offset of [-2.6, 2.6]) addCylinder(portal, 0.3, 0.3, 6.8, [offset, 3.6, 3.4], cream, 8);
      // Minaret north of the cube: square base, square shaft, an open
      // balcony box and a small dome.
      const MX = CX + 32;
      addBox(g, [8, 9, 8], [MX, 4.5, CZ], cream);
      addBox(g, [5, 30, 5], [MX, 24, CZ], cream);
      addBox(g, [6.4, 4, 6.4], [MX, 41, CZ], cream);
      for (let face = 0; face < 4; face++) {
        const angle = (face / 4) * Math.PI * 2;
        const opening = new THREE.Mesh(roundArch(1.4, 2.4), archDark);
        opening.position.set(MX + Math.sin(angle) * 3.26, 39.8, CZ + Math.cos(angle) * 3.26);
        opening.rotation.y = angle;
        g.add(opening);
      }
      addBox(g, [7, 0.5, 7], [MX, 43.2, CZ], cream);
      addLathe(g, domeProfile(2.4, 3.2, 0.12, 8), 12, [MX, 43.45, CZ], cream);
      addFinial(g, [MX, 46.5, CZ], 0.5, cream);
      // Pink-domed gate pavilion at the south gate.
      const GX = CX - 41;
      addBox(g, [8, 7, 8], [GX, 3.5, CZ], cream);
      addLathe(g, domeProfile(3.4, 3.6, 0.1, 8), 12, [GX, 7, CZ], pink);
      g.updateMatrix();
      const seat = (x: number, z: number) => new THREE.Vector3(x, 0, z).applyMatrix4(g.matrix);
      const cubeSeat = seat(CX, CZ);
      solid(cubeSeat.x, cubeSeat.z, NS / 2, TOP);
      const minaretSeat = seat(MX, CZ);
      solid(minaretSeat.x, minaretSeat.z, 3.4, 46);
      const perchSeat = seat(CX + 6, CZ + (EW - sideEW) / 2);
      perchTarget = [perchSeat.x, perchSeat.z];
    }
  }
  return { perchTarget };
}
