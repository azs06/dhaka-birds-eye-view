import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildPolicePlaza(ctx: LandmarkBuildContext) {
  const {
    anchor, frame, slab, ribbonGlass, landmarkBark, roofGrey, walls, addBox, group, rectPane, cream, glass, darkGlass,
    solidBox, silverPanel, plantGrey,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Police Plaza Concord, Gulshan Avenue: a four-storey shopping podium
  // over the whole lakeside site, banded in chocolate brown with a cream
  // diamond-lattice frieze and a glass shopfront, carrying two cream slab
  // towers. Brown piers run up every bay and corner, green glass strips
  // fill the tower corners, and the top two floors are a glazed crown
  // band. The main slab (40 × 24 m, long side N–S) stands toward the
  // avenue; the narrower one is set back behind it on the west. The OSM
  // extrusion is the podium; the frame's +Z faces the avenue (east).
  const TOWER = 366560370;
  const podium = anchor(TOWER);
  const site = frame(TOWER, [1, 0]);
  if (podium && site) {
    const PODIUM = podium.height;
    slab(TOWER, 0.4, 4.2, 1.006, ribbonGlass);
    for (const [y, h] of [[4.6, 0.6], [9.4, 0.5], [15.6, 0.5]] as const) slab(TOWER, y, h, 1.01, landmarkBark);
    slab(TOWER, PODIUM - 0.5, 0.9, 1.016, landmarkBark);
    slab(TOWER, PODIUM + 0.4, 0.1, 0.97, roofGrey);
    // The diamond lattice frieze between the two upper bands.
    for (const edge of walls(TOWER)) {
      if (edge.length < 6) continue;
      const count = Math.floor(edge.length / 4.4);
      for (let index = 0; index < count; index++) {
        const along = (edge.length / count) * (index + 0.5);
        for (const tilt of [-0.72, 0.72]) {
          const bar = addBox(group, [0.24, 6.6, 0.16], [edge.ax + edge.dx * along + edge.nx * 0.3, 12.65, edge.az + edge.dz * along + edge.nz * 0.3], landmarkBark);
          bar.rotation.set(0, edge.rotationY, tilt);
        }
      }
    }
    const turn = site.g.rotation.y;
    const toGroup = (x: number, z: number): [number, number] => [
      site.g.position.x + x * Math.cos(turn) + z * Math.sin(turn),
      site.g.position.z - x * Math.sin(turn) + z * Math.cos(turn),
    ];
    const pane = rectPane(2.4, 1.8);
    const slabTower = (x0: number, x1: number, z0: number, z1: number, roof: number) => {
      const w = x1 - x0;
      const d = z1 - z0;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const rise = roof - PODIUM;
      addBox(site.g, [w, rise, d], [cx, PODIUM + rise / 2, cz], cream);
      // Glazed crown band over the top two floors, then a cream parapet.
      addBox(site.g, [w + 0.3, 6.4, d + 0.3], [cx, roof - 3.6, cz], glass);
      addBox(site.g, [w + 0.7, 1.2, d + 0.7], [cx, roof + 0.2, cz], cream);
      addBox(site.g, [w - 0.6, 0.12, d - 0.6], [cx, roof + 0.86, cz], roofGrey);
      const faces = [
        { length: w, nx: 0, nz: 1, at: (u: number): [number, number] => [x0 + u, z1], turnY: 0 },
        { length: w, nx: 0, nz: -1, at: (u: number): [number, number] => [x1 - u, z0], turnY: Math.PI },
        { length: d, nx: 1, nz: 0, at: (u: number): [number, number] => [x1, z1 - u], turnY: Math.PI / 2 },
        { length: d, nx: -1, nz: 0, at: (u: number): [number, number] => [x0, z0 + u], turnY: -Math.PI / 2 },
      ];
      for (const face of faces) {
        const bays = Math.max(2, Math.round(face.length / 4));
        const bay = face.length / bays;
        // Brown piers at every bay line, full height, standing proud.
        for (let index = 0; index <= bays; index++) {
          const [px, pz] = face.at(index * bay);
          const corner = index === 0 || index === bays;
          const pier = addBox(site.g, [corner ? 1.3 : 0.8, rise + 0.8, corner ? 1.3 : 0.5], [px + face.nx * 0.2, PODIUM + (rise + 0.8) / 2, pz + face.nz * 0.2], landmarkBark);
          pier.rotation.y = face.turnY;
        }
        for (let index = 0; index < bays; index++) {
          const [bx, bz] = face.at((index + 0.5) * bay);
          // Green glass fills one corner bay of each face full height (so
          // every corner carries one glass strip); the rest are punched.
          if (index === bays - 1) {
            addBox(site.g, face.nx ? [0.2, rise - 7.2, bay - 1] : [bay - 1, rise - 7.2, 0.2], [bx + face.nx * 0.08, PODIUM + (rise - 7.2) / 2, bz + face.nz * 0.08], glass);
            continue;
          }
          for (let y = PODIUM + 1.2; y < roof - 8; y += 3.3) {
            const opening = new THREE.Mesh(pane, darkGlass);
            opening.position.set(bx + face.nx * 0.08, y, bz + face.nz * 0.08);
            opening.rotation.y = face.turnY;
            site.g.add(opening);
          }
        }
      }
      const [gx, gz] = toGroup(cx, cz);
      const c = Math.abs(Math.cos(turn));
      const s = Math.abs(Math.sin(turn));
      solidBox(gx, gz, c * w / 2 + s * d / 2, s * w / 2 + c * d / 2, roof + 0.8);
    };
    const MAIN_TOP = 72;
    slabTower(-24, 16, 2, 26, MAIN_TOP);
    slabTower(-10, 12, -20, 3, 70);
    // The lit sign frame and the plant house on the main roof.
    const deck = MAIN_TOP + 0.92;
    for (const x of [-7, 7]) addBox(site.g, [0.4, 5.4, 0.4], [x - 4, deck + 2.7, 8], silverPanel);
    for (const y of [1.6, 5.2]) addBox(site.g, [14.4, 0.3, 0.3], [-4, deck + y, 8], silverPanel);
    for (let index = 0; index < 4; index++) {
      const strut = addBox(site.g, [0.2, 4.6, 0.2], [-9.25 + index * 3.5, deck + 3.4, 8], silverPanel);
      strut.rotation.z = index % 2 ? 0.66 : -0.66;
    }
    addBox(site.g, [9, 3.4, 6], [-4, deck + 1.7, 18], plantGrey);
    colliderTop = PODIUM + 0.6;
    perchTarget = toGroup(12, 22);
  }
  return { colliderTop, perchTarget };
}
