import * as THREE from "three";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildArmyStadium(ctx: LandmarkBuildContext) {
  const {
    addQuads, group, lawn, plazaRed, concrete, paleConcrete, addBox, landmarkLightCanopy, whiteStone, brickTrim,
    atriumGlass, solidBox, addBeam, solid, clearOval,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Bangladesh Army Stadium, Banani (OSM 24821768, 145 × 218 m): a pale
  // single-tier bowl round a red eight-lane running track and a striped
  // football field, the renovated two-storey brick-and-glass grandstand
  // on the west straight under a long flat white canopy, and four lattice
  // floodlight pylons at the corners. Local +Z faces west (279°) toward
  // Airport Road; the long axis is local X (+X is south).
  colliderTop = 1;
  const SEG = 72;
  // A rounded-rectangle (superellipse) outline with half axes a (X) and b (Z).
  const rim = (a: number, b: number, theta: number, power = 3): [number, number] => {
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    return [a * Math.sign(s) * Math.abs(s) ** (2 / power), b * Math.sign(c) * Math.abs(c) ** (2 / power)];
  };
  // A ring of quads between two outlines ([a, b, power] each) at heights
  // yIn and yOut, facing up, or (for a wall) in toward the field or out.
  const ring = (inner: [number, number, number], outer: [number, number, number], yIn: number, yOut: number, facing: "up" | "in" | "out" = "up") => {
    const quads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
    for (let index = 0; index < SEG; index++) {
      const t0 = (index / SEG) * Math.PI * 2;
      const t1 = ((index + 1) / SEG) * Math.PI * 2;
      const i0 = rim(inner[0], inner[1], t0, inner[2]);
      const i1 = rim(inner[0], inner[1], t1, inner[2]);
      const o0 = rim(outer[0], outer[1], t0, outer[2]);
      const o1 = rim(outer[0], outer[1], t1, outer[2]);
      const sign = facing === "in" ? -1 : 1;
      const out: QuadPoint = facing === "up" ? [0, 1, 0] : [sign * i0[0], 0, sign * i0[1]];
      quads.push([[i0[0], yIn, i0[1]], [i1[0], yIn, i1[1]], [o1[0], yOut, o1[1]], [o0[0], yOut, o0[1]], out]);
    }
    return quads;
  };
  const TRACK_IN: [number, number, number] = [75, 42.5, 2.6];
  const TRACK_OUT: [number, number, number] = [85, 52.5, 2.6];
  const APRON: [number, number, number] = [89, 57, 2.8];
  const BOWL_TOP: [number, number, number] = [107, 71, 3];
  const OUTER: [number, number, number] = [108.5, 72.5, 3];
  // Infield (a fan of triangles drawn as degenerate quads), track, apron.
  const infield: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
  for (let index = 0; index < SEG; index++) {
    const a = rim(TRACK_IN[0], TRACK_IN[1], (index / SEG) * Math.PI * 2, TRACK_IN[2]);
    const b = rim(TRACK_IN[0], TRACK_IN[1], ((index + 1) / SEG) * Math.PI * 2, TRACK_IN[2]);
    infield.push([[0, 0.08, 0], [a[0], 0.08, a[1]], [b[0], 0.08, b[1]], [0, 0.08, 0], [0, 1, 0]]);
  }
  addQuads(group, infield, lawn);
  addQuads(group, ring(TRACK_IN, TRACK_OUT, 0.1, 0.1), plazaRed);
  addQuads(group, ring(TRACK_OUT, APRON, 0.1, 0.1), concrete);
  // The terraces rise from a 1.2 m front wall to 9 m at the back, with a
  // parapet and the outer wall round the outside.
  addQuads(group, [
    ...ring(APRON, APRON, 0, 1.2, "in"),
    ...ring(BOWL_TOP, OUTER, 10, 10),
    ...ring(BOWL_TOP, BOWL_TOP, 9, 10, "in"),
    ...ring(OUTER, OUTER, 0, 10, "out"),
  ], concrete);
  addQuads(group, ring(APRON, BOWL_TOP, 1.2, 9), paleConcrete);
  // Football field with mown stripes and goal mouths.
  addBox(group, [105, 0.1, 68], [0, 0.12, 0], lawn).castShadow = false;
  for (let stripe = -3; stripe <= 3; stripe += 2) addBox(group, [105 / 7, 0.06, 68], [stripe * (105 / 7), 0.2, 0], landmarkLightCanopy).castShadow = false;
  for (const end of [-1, 1]) addBox(group, [0.4, 2.4, 7.3], [end * 52.5, 1.3, 0], whiteStone);
  // West grandstand: a 120 m two-storey block behind the west terraces,
  // brick below, a teal glass band above, a cream fascia and name board,
  // and the cantilevered white canopy over the seats.
  addBox(group, [120, 12, 14], [0, 6, 73], paleConcrete);
  addBox(group, [118, 4.6, 0.3], [0, 2.5, 80.1], brickTrim);
  addBox(group, [118, 3.6, 0.3], [0, 8, 80.1], atriumGlass);
  addBox(group, [30, 2.6, 1.2], [0, 13.3, 78.6], paleConcrete);
  addBox(group, [110, 0.8, 21], [0, 16.4, 68.5], whiteStone);
  for (let x = -50; x <= 50; x += 12.5) addBox(group, [0.8, 4.4, 0.8], [x, 14, 78.4], whiteStone);
  solidBox(0, 70, 60, 11, 16.8);
  // Four lattice floodlight pylons at the corners, lamps turned inward.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 100;
      const pz = sz * 68;
      const pylon = new THREE.Group();
      pylon.position.set(px, 0, pz);
      pylon.rotation.y = Math.atan2(-px, -pz);
      group.add(pylon);
      const H = 38;
      for (const cx of [-1, 1]) {
        for (const cz of [-1, 1]) addBeam(pylon, [cx * 2.2, 0, cz * 2.2], [cx * 0.8, H, cz * 0.8], 0.35, 0.35, concrete);
      }
      for (let y = 6; y < H; y += 8) {
        const r = 2.2 - (1.4 * y) / H;
        for (const cz of [-1, 1]) addBeam(pylon, [-r, y, cz * r], [r, y + 4, cz * r], 0.2, 0.2, concrete);
      }
      addBox(pylon, [7, 4.6, 0.9], [0, H + 2, 0.6], whiteStone).rotation.x = 0.35;
      addBox(pylon, [7.4, 0.5, 2.2], [0, H - 0.4, 0], concrete);
      solid(px, pz, 2.5, H + 4.5);
    }
  }
  // The bowl strikes as a ring of columns; the field stays open.
  for (let index = 0; index < 28; index++) {
    const [x, z] = rim(98, 64, (index / 28) * Math.PI * 2, 3);
    solid(x, z, 10, 9.5);
  }
  clearOval(0, 0, 108.5, 80, 10);
  perchTarget = [0, 66];
  return { colliderTop, perchTarget };
}
