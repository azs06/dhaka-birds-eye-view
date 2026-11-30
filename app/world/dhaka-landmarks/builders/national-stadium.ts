import * as THREE from "three";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildNationalStadium(ctx: LandmarkBuildContext) {
  const {
    addQuads, group, lawn, terracotta, addBox, landmarkLightCanopy, whiteStone, concrete, paleConcrete, plazaRed,
    rectPane, archDark, addBeam, solidBox, solid, clearOval,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // National Stadium, Motijheel (OSM 24477071, 229 × 220 m): a near-
  // round single-tier concrete bowl raked up to an 18 m rim, its grey
  // seating broken by a regular rhythm of red-orange seat blocks, round
  // a red athletics track and a north–south football pitch. A white
  // cantilever roof covers the ESE stand, a press box breaks the north
  // rim, and four 50 m lattice floodlight masts stand at the diagonals.
  // Local axes are world axes (+X east, +Z south).
  colliderTop = 1;
  const SEG = 80;
  // A rounded outline with half axes a (X) and b (Z); theta runs from +Z
  // (south) toward +X (east), so a bearing B sits at theta = π − B.
  const rim = (a: number, b: number, theta: number, power = 2.2): [number, number] => {
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    return [a * Math.sign(s) * Math.abs(s) ** (2 / power), b * Math.sign(c) * Math.abs(c) ** (2 / power)];
  };
  type Outline = [number, number, number];
  const ring = (inner: Outline, outer: Outline, yIn: number, yOut: number, facing: "up" | "down" | "in" | "out" = "up", from = 0, to = Math.PI * 2, steps = SEG) => {
    const quads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
    for (let index = 0; index < steps; index++) {
      const t0 = from + ((to - from) * index) / steps;
      const t1 = from + ((to - from) * (index + 1)) / steps;
      const i0 = rim(inner[0], inner[1], t0, inner[2]);
      const i1 = rim(inner[0], inner[1], t1, inner[2]);
      const o0 = rim(outer[0], outer[1], t0, outer[2]);
      const o1 = rim(outer[0], outer[1], t1, outer[2]);
      const sign = facing === "in" ? -1 : 1;
      const out: QuadPoint = facing === "up" ? [0, 1, 0] : facing === "down" ? [0, -1, 0] : [sign * i0[0], 0, sign * i0[1]];
      quads.push([[i0[0], yIn, i0[1]], [i1[0], yIn, i1[1]], [o1[0], yOut, o1[1]], [o0[0], yOut, o0[1]], out]);
    }
    return quads;
  };
  const TRACK_IN: Outline = [43, 58, 2.7];
  const TRACK_OUT: Outline = [52, 69, 2.7];
  const FIELD: Outline = [80, 87, 2.2];
  const BOWL_TOP: Outline = [104, 112, 2.2];
  const OUTER: Outline = [108, 116, 2.2];
  // Infield lawn (a fan drawn as degenerate quads), the track.
  const infield: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
  for (let index = 0; index < SEG; index++) {
    const a = rim(FIELD[0], FIELD[1], (index / SEG) * Math.PI * 2, FIELD[2]);
    const b = rim(FIELD[0], FIELD[1], ((index + 1) / SEG) * Math.PI * 2, FIELD[2]);
    infield.push([[0, 0.08, 0], [a[0], 0.08, a[1]], [b[0], 0.08, b[1]], [0, 0.08, 0], [0, 1, 0]]);
  }
  addQuads(group, infield, lawn);
  addQuads(group, ring(TRACK_IN, TRACK_OUT, 0.14, 0.14), terracotta);
  // Football pitch with mown stripes, white lines and goals.
  addBox(group, [72, 0.1, 104], [0, 0.18, 0], lawn).castShadow = false;
  for (let stripe = -4; stripe <= 4; stripe += 2) addBox(group, [72, 0.06, 104 / 9], [0, 0.26, stripe * (104 / 9)], landmarkLightCanopy).castShadow = false;
  for (const [w, d, x, z] of [[72, 0.25, 0, -52], [72, 0.25, 0, 52], [0.25, 104, -36, 0], [0.25, 104, 36, 0], [72, 0.25, 0, 0]] as const) {
    addBox(group, [w, 0.05, d], [x, 0.32, z], whiteStone).castShadow = false;
  }
  for (const end of [-1, 1]) addBox(group, [7.3, 2.4, 0.4], [0, 1.4, end * 52.2], whiteStone);
  // The bowl: a 2 m front wall, seating raked to the 18 m rim in sectors
  // of grey with red seat blocks, a walkway, and the outer facade.
  addQuads(group, [
    ...ring(FIELD, FIELD, 0, 2, "in"),
    ...ring(BOWL_TOP, OUTER, 18.6, 18.6),
    ...ring(BOWL_TOP, BOWL_TOP, 18, 18.6, "in"),
    ...ring(OUTER, OUTER, 0, 18.6, "out"),
  ], concrete);
  const SECTORS = 36;
  const greyQuads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
  const redQuads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
  const MID: Outline = [93, 100.5, 2.2];
  for (let sector = 0; sector < SECTORS; sector++) {
    const a0 = (sector / SECTORS) * Math.PI * 2;
    const a1 = ((sector + 0.62) / SECTORS) * Math.PI * 2;
    const a2 = ((sector + 1) / SECTORS) * Math.PI * 2;
    // Lower tier: red blocks alternate with grey; upper tier: grey with
    // a narrow red aisle band.
    greyQuads.push(...ring(FIELD, MID, 2, 10.5, "up", a0, a1, 2));
    redQuads.push(...ring(FIELD, MID, 2, 10.5, "up", a1, a2, 2));
    greyQuads.push(...ring(MID, BOWL_TOP, 10.5, 18, "up", a0, a2 - 0.012, 2));
    redQuads.push(...ring(MID, BOWL_TOP, 10.5, 18, "up", a2 - 0.012, a2, 1));
  }
  addQuads(group, greyQuads, paleConcrete);
  addQuads(group, redQuads, plazaRed);
  // Dark concourse openings round the outer facade.
  for (let index = 0; index < 48; index++) {
    const theta = ((index + 0.5) / 48) * Math.PI * 2;
    const [x, z] = rim(OUTER[0] + 0.08, OUTER[1] + 0.08, theta, OUTER[2]);
    const opening = new THREE.Mesh(rectPane(5, 3.2), archDark);
    opening.position.set(x, 13.5, z);
    opening.rotation.y = Math.atan2(x / OUTER[0] ** 2, z / OUTER[1] ** 2);
    group.add(opening);
  }
  // The covered ESE stand (bearings 100–160°): a white cantilever roof
  // on raking back girders and columns behind the rim.
  const ROOF_FROM = Math.PI - (160 * Math.PI) / 180;
  const ROOF_TO = Math.PI - (100 * Math.PI) / 180;
  const ROOF_IN: Outline = [88, 95.5, 2.2];
  const ROOF_OUT: Outline = [109, 117, 2.2];
  addQuads(group, [
    ...ring(ROOF_IN, ROOF_OUT, 23.4, 25.2, "up", ROOF_FROM, ROOF_TO, 16),
    ...ring(ROOF_IN, ROOF_OUT, 22.8, 24.6, "down", ROOF_FROM, ROOF_TO, 16),
    ...ring(ROOF_IN, ROOF_IN, 22.8, 23.4, "in", ROOF_FROM, ROOF_TO, 16),
    ...ring(ROOF_OUT, ROOF_OUT, 24.6, 25.2, "out", ROOF_FROM, ROOF_TO, 16),
  ], whiteStone);
  for (let index = 0; index <= 8; index++) {
    const theta = ROOF_FROM + ((ROOF_TO - ROOF_FROM) * index) / 8;
    const [bx, bz] = rim(108, 116, theta);
    const [fx, fz] = rim(90, 97.5, theta);
    addBeam(group, [bx, 25.6, bz], [fx, 23.8, fz], 0.6, 0.9, concrete);
    addBox(group, [0.9, 25, 0.9], [bx, 12.5, bz], concrete);
  }
  // The press box breaking the north rim.
  addBox(group, [16, 6, 9], [0, 21, -110], whiteStone);
  addBox(group, [16.4, 0.7, 9.4], [0, 24.2, -110], plazaRed);
  addBox(group, [14, 2.6, 0.2], [0, 21, -105.4], archDark);
  solidBox(0, -110, 8, 4.5, 24.6);
  // Four lattice floodlight masts at the diagonals, lamps turned inward.
  for (const bearing of [45, 135, 225, 315]) {
    const theta = Math.PI - (bearing * Math.PI) / 180;
    const px = Math.sin(theta) * 124;
    const pz = Math.cos(theta) * 128;
    const mast = new THREE.Group();
    mast.position.set(px, 0, pz);
    mast.rotation.y = Math.atan2(-px, -pz);
    group.add(mast);
    const H = 50;
    for (const cx of [-1, 1]) {
      for (const cz of [-1, 1]) addBeam(mast, [cx * 1.6, 0, cz * 1.6], [cx * 0.8, H, cz * 0.8], 0.32, 0.32, concrete);
    }
    for (let y = 5; y < H - 2; y += 6) {
      const r = 1.6 - (0.8 * y) / H;
      const r2 = 1.6 - (0.8 * (y + 6)) / H;
      for (const cz of [-1, 1]) addBeam(mast, [-r, y, cz * r], [r2, y + 6, cz * r2], 0.16, 0.16, concrete);
      for (const cx of [-1, 1]) addBeam(mast, [cx * r, y, -r], [cx * r2, y + 6, r2], 0.16, 0.16, concrete);
    }
    addBox(mast, [7, 5, 0.9], [0, H + 2.4, 0.8], whiteStone).rotation.x = 0.4;
    addBox(mast, [7.6, 0.5, 2.6], [0, H - 0.3, 0], concrete);
    solid(px, pz, 5, H + 5);
  }
  // The bowl strikes as a ring of overlapping columns over the upper
  // tier and rim (the field stays open), the covered stand's roof as a
  // second ring over its sector.
  for (let index = 0; index < 56; index++) {
    const [x, z] = rim(101, 109, (index / 56) * Math.PI * 2);
    solid(x, z, 10, 18.6);
  }
  for (let index = 0; index < 48; index++) {
    const [x, z] = rim(89, 96, (index / 48) * Math.PI * 2);
    solid(x, z, 6.5, 10.5);
  }
  for (let index = 0; index <= 10; index++) {
    for (const [ra, rb] of [[95, 102.5], [108, 115.5]]) {
      const [x, z] = rim(ra, rb, ROOF_FROM + ((ROOF_TO - ROOF_FROM) * index) / 10);
      solid(x, z, 8, 24.6);
    }
  }
  clearOval(0, 0, 108, 116, 10);
  // The front edge of the covered stand's roof.
  perchTarget = rim(93, 100.5, Math.PI - (130 * Math.PI) / 180);
  return { colliderTop, perchTarget };
}
