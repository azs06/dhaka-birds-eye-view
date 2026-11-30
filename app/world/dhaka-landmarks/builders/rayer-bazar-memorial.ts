import type { LandmarkBuildContext } from "../context";

export function buildRayerBazarMemorial(ctx: LandmarkBuildContext) {
  const { addBox, group, plazaRed, solid, recess, brick, lawn, brickTrim, addLandmarkTree, clearSite } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Martyred Intellectuals Memorial, Rayer Bazar (OSM 1074764129): a
  // 0.9 m thick red-brick wall, 115.8 m long and 17.7 m at its highest,
  // curving round the west side of a still D-shaped pool. Its top is
  // broken: low and torn at both ends, rising to a ragged crest, with a
  // square window cut through it south of the middle. A black granite
  // pillar stands in the water, and a red-brick plaza with square lawns
  // looks across the pool at the wall. The pool (OSM 320577211) is drawn
  // from the map's water. Local +Z faces ENE (77°) toward the plaza; +X
  // runs NNW (347°) along the pool's straight east edge at z = −5.6.
  boundsCollider = false;
  const CX = 1.2;
  const CHORD = -5.6;
  const A = 44.2;
  const B = 24;
  // The wall top from the SSE end (u = 0) round to the NNW end (u = 1).
  const crest = (u: number) => {
    // Torn brick steps up from the SSE end, a long high run with the
    // ragged crest, then torn steps down to the NNW end (photo 03).
    const rise = [3.2, 5.4, 8.2, 10.6];
    if (u < 0.12) return rise[Math.floor((u / 0.12) * rise.length)];
    if (u < 0.36) return 11.4 + ((u - 0.12) / 0.24) * 3.8;
    if (u < 0.5) return 15.2 + ((u - 0.36) / 0.14) * 2.5;
    if (u < 0.74) return 17.7 - ((u - 0.5) / 0.24) * 2;
    const steps = [14.6, 12.8, 11.6, 9.4, 8.2, 6, 4.6];
    return steps[Math.min(steps.length - 1, Math.floor(((u - 0.74) / 0.26) * steps.length))];
  };
  const SEGMENTS = 30;
  const WINDOW = 11;
  const point = (u: number): [number, number] => {
    const phi = Math.PI + 0.08 - u * (Math.PI + 0.16);
    return [CX + A * Math.cos(phi), CHORD - B * Math.sin(phi)];
  };
  for (let index = 0; index < SEGMENTS; index++) {
    const u0 = index / SEGMENTS;
    const u1 = (index + 1) / SEGMENTS;
    const [x0, z0] = point(u0);
    const [x1, z1] = point(u1);
    // A ragged crest: a small deterministic jitter on every segment.
    const height = crest((u0 + u1) / 2) + (((index * 7) % 5) - 2) * 0.22;
    const length = Math.hypot(x1 - x0, z1 - z0);
    const turn = Math.atan2(-(z1 - z0), x1 - x0);
    const pieces: Array<[number, number]> = index === WINDOW ? [[0, 4.8], [9.4, height]] : [[0, height]];
    for (const [bottom, top] of pieces) {
      const piece = addBox(group, [length + 0.35, top - bottom, 0.9], [(x0 + x1) / 2, (bottom + top) / 2, (z0 + z1) / 2], plazaRed);
      piece.rotation.y = turn;
    }
    if (index % 2 === 0) solid((x0 + x1) / 2, (z0 + z1) / 2, 3.2, height);
  }
  // The black granite pillar in the water, and the dark slab near it.
  addBox(group, [3.2, 9.6, 3.2], [8, 4.4, CHORD - 4], recess);
  addBox(group, [5, 0.14, 5], [-15, -0.33, CHORD - 2.4], recess);
  solid(8, CHORD - 4, 2, 9.2);
  // The low brick parapet along the pool's straight edge, broken by a
  // landing at its middle.
  for (const [x0, x1] of [[-40, -6], [6, 43]] as const) addBox(group, [x1 - x0, 1, 0.6], [(x0 + x1) / 2, 0.3, CHORD + 0.4], brick);
  addBox(group, [12, 0.5, 3], [0, 0.1, CHORD + 1.6], brick);
  // Lawn over the whole site, the red-brick plaza, its sunken central
  // lawn and the square lawn panels either side.
  // (The lawn leaves the pool and the strip inside the wall uncovered.)
  addBox(group, [210, 0.06, 16], [0, 0.03, -38], lawn).castShadow = false;
  for (const sx of [-1, 1]) addBox(group, [59, 0.06, 25], [sx * 75.5, 0.03, -17.5], lawn).castShadow = false;
  addBox(group, [210, 0.06, 53], [0, 0.03, 21.5], lawn).castShadow = false;
  addBox(group, [96, 0.1, 46], [1, 0.08, 19], brickTrim).castShadow = false;
  addBox(group, [42, 0.08, 17], [1, 0.16, 23], lawn).castShadow = false;
  for (const sx of [-1, 1]) {
    for (const x of [28, 41]) for (const z of [8, 21, 34]) addBox(group, [10.5, 0.1, 10.5], [1 + sx * x, 0.16, z], lawn).castShadow = false;
  }
  // Brick paths across the lawns beyond the plaza.
  for (const x of [-62, -78, -94, 64, 80, 96]) addBox(group, [3, 0.08, 90], [x, 0.07, 1], brickTrim).castShadow = false;
  addBox(group, [206, 0.08, 3], [0, 0.07, 44], brickTrim).castShadow = false;
  // Trees line the outer edges of the site, never between plaza and wall.
  for (let x = -96; x <= 96; x += 16) addLandmarkTree(group, x, 40.5 + ((x / 16) % 2) * 2.5, 4.4, 5.6);
  for (const sx of [-1, 1]) for (let z = -38; z <= 30; z += 17) addLandmarkTree(group, sx * 101, z, 4.6, 6);
  clearSite(0, 1, 106, 48);
  // The crest at the wall's highest point.
  perchTarget = point(0.5);
  return { perchTarget, boundsCollider };
}
