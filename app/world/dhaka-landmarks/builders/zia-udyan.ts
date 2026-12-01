import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildZiaUdyan(ctx: LandmarkBuildContext) {
  const {
    addBox, group, marble, addCylinder, whiteStone, recess, water, lawn, addCone, atriumGlass, addBeam, plazaBrick,
    treeCrownGeo, concrete, clearSite, solid, solidBox,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Zia Udyan (Chandrima Udyan): Ziaur Rahman's mausoleum, a white marble
  // square with four corner wall blocks, a round dark pool holding two
  // grass-topped graves and a green glass pyramid on a white frame, set
  // diagonally. A red-brick axis walk runs south to the grey tied-arch
  // footbridge over Crescent Lake, on Kahn's Parliament axis (355°).
  // Local +Z points south (175°) toward the bridge; the lake (map water,
  // OSM 438559926) spans local z ≈ 133–187 on the axis.
  colliderTop = 8;
  addBox(group, [46, 0.6, 46], [0, 0.3, 0], marble).castShadow = false;
  // The grave pool: a white ring walk, a black granite pool and two
  // grass-topped marble graves side by side, long axis north–south.
  addCylinder(group, 11.5, 11.5, 0.2, [0, 0.7, 0], whiteStone, 32).castShadow = false;
  addCylinder(group, 7.2, 7.2, 0.24, [0, 0.74, 0], recess, 28).castShadow = false;
  addCylinder(group, 6.7, 6.7, 0.1, [0, 0.84, 0], water, 28).castShadow = false;
  for (const x of [-1.7, 1.7]) {
    addBox(group, [2.3, 1.0, 5.6], [x, 1.2, 0], whiteStone);
    addBox(group, [2.0, 0.1, 5.2], [x, 1.75, 0], lawn).castShadow = false;
  }
  for (let strip = 0; strip < 24; strip++) {
    const angle = (strip / 24) * Math.PI * 2;
    const radial = addBox(group, [0.35, 0.06, 3.4], [Math.sin(angle) * 9.4, 0.82, Math.cos(angle) * 9.4], marble);
    radial.rotation.y = angle;
    radial.castShadow = false;
  }
  // Four corner wall blocks with black granite panels on their inner faces.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(group, [12, 7.4, 12], [sx * 15, 4.3, sz * 15], whiteStone);
      addBox(group, [12.6, 0.5, 12.6], [sx * 15, 8.2, sz * 15], marble);
      addBox(group, [6, 4, 0.2], [sx * 15, 4, sz * 8.9], recess);
      addBox(group, [0.2, 4, 6], [sx * 8.9, 4, sz * 15], recess);
    }
  }
  // The pyramid: 26 m square in plan, turned 45° to the plaza (so a cone
  // of four sides has its corners on the axes), eaves 11 m, apex 17.5 m,
  // with white frame edges and paired struts down to the wall blocks.
  const EAVE = 11;
  const APEX = 17.5;
  const CORNER = 18.4;
  addCone(group, CORNER, APEX - EAVE, [0, (EAVE + APEX) / 2, 0], atriumGlass, 4);
  for (let corner = 0; corner < 4; corner++) {
    const angle = (corner * Math.PI) / 2;
    const [cx, cz] = [Math.sin(angle) * CORNER, Math.cos(angle) * CORNER];
    const [nx, nz] = [Math.sin(angle + Math.PI / 2) * CORNER, Math.cos(angle + Math.PI / 2) * CORNER];
    // Eave beam to the next corner, and the hip up to the apex.
    const eave = addBox(group, [0.55, 0.55, Math.hypot(nx - cx, nz - cz)], [(cx + nx) / 2, EAVE, (cz + nz) / 2], whiteStone);
    eave.rotation.y = Math.atan2(nx - cx, nz - cz);
    const hip = new THREE.Group();
    hip.position.set(cx / 2, (EAVE + APEX) / 2, cz / 2);
    hip.rotation.y = Math.atan2(cx, cz);
    group.add(hip);
    addBox(hip, [0.5, 0.5, Math.hypot(CORNER, APEX - EAVE) + 0.3], [0, 0, 0], whiteStone).rotation.x = Math.atan2(APEX - EAVE, CORNER);
    // A strut from each neighbouring wall block's inner corner.
    for (const side of [-1, 1]) {
      const tx = Math.sin(angle) * 9.5 + Math.sin(angle + (side * Math.PI) / 2) * 9.5;
      const tz = Math.cos(angle) * 9.5 + Math.cos(angle + (side * Math.PI) / 2) * 9.5;
      addBeam(group, [tx, 8.4, tz], [cx * 0.97, EAVE - 0.2, cz * 0.97], 0.8, 0.8, whiteStone);
    }
  }
  // The red-brick axis walk south to the bridge, lined with clipped
  // shrub balls, and the bridge itself on the same line.
  const BRIDGE: [number, number] = [-6, 160];
  const axis = new THREE.Group();
  axis.rotation.y = Math.atan2(BRIDGE[0], BRIDGE[1]);
  group.add(axis);
  const WALK_FROM = 23;
  const WALK_TO = 131;
  addBox(axis, [10, 0.14, WALK_TO - WALK_FROM], [0, 0.07, (WALK_FROM + WALK_TO) / 2], plazaBrick).castShadow = false;
  for (let z = WALK_FROM + 4; z < WALK_TO - 2; z += 9) {
    for (const side of [-1, 1]) {
      const shrub = new THREE.Mesh(treeCrownGeo, lawn);
      shrub.position.set(side * 6.4, 1.0, z);
      shrub.scale.set(1.3, 1.0, 1.3);
      shrub.castShadow = true;
      axis.add(shrub);
    }
  }
  // Tied-arch footbridge: a 5 m deck about 1.6 m above the water, two grey
  // concrete box ribs rising 8 m and leaning outward, a white zig-zag of
  // hangers and white cross ties at the crown. Brick landings on both banks.
  const bridge = new THREE.Group();
  bridge.position.set(0, 0, Math.hypot(BRIDGE[0], BRIDGE[1]));
  axis.add(bridge);
  const SPAN = 58;
  const DECK = 1.2;
  const RISE = 8;
  addBox(bridge, [5.2, 0.6, SPAN + 4], [0, DECK - 0.3, 0], concrete);
  // The north landing steps down into the walk; the south one meets the
  // lakeside road (local +Z) directly.
  addBox(bridge, [14, DECK, 7], [0, DECK / 2, -(SPAN / 2 + 3.5)], plazaBrick);
  addBox(bridge, [16, 0.5, 2.5], [0, 0.25, -(SPAN / 2 + 8.2)], plazaBrick);
  addBox(bridge, [10, DECK, 3], [0, DECK / 2, SPAN / 2 + 1.5], plazaBrick);
  const ribPoint = (t: number, side: number): [number, number, number] => {
    const z = -SPAN / 2 + t * SPAN;
    const lift = RISE * (1 - ((2 * t - 1) ** 2));
    return [side * (3.1 + lift * 0.17), DECK + lift, z];
  };
  const strutBetween = (a: [number, number, number], b: [number, number, number], thickness: [number, number], material: THREE.Material) => (
    addBeam(bridge, a, b, thickness[0], thickness[1], material, 0.2)
  );
  const RIB_STEPS = 12;
  for (const side of [-1, 1]) {
    for (let step = 0; step < RIB_STEPS; step++) {
      strutBetween(ribPoint(step / RIB_STEPS, side), ribPoint((step + 1) / RIB_STEPS, side), [0.9, 1.4], concrete);
    }
    const HANGERS = 14;
    for (let index = 0; index < HANGERS; index++) {
      const t0 = (index + 0.15) / (HANGERS + 0.3);
      const t1 = (index + 0.65) / (HANGERS + 0.3);
      const t2 = (index + 1.15) / (HANGERS + 0.3);
      const deckA: [number, number, number] = [side * 2.5, DECK, -SPAN / 2 + t0 * SPAN];
      const deckB: [number, number, number] = [side * 2.5, DECK, -SPAN / 2 + t2 * SPAN];
      const rib = ribPoint(t1, side);
      rib[1] -= 0.6;
      if (rib[1] - DECK < 1.2) continue;
      strutBetween(deckA, rib, [0.22, 0.22], whiteStone);
      strutBetween(rib, deckB, [0.22, 0.22], whiteStone);
    }
  }
  for (const t of [0.42, 0.5, 0.58]) {
    const [x, y, z] = ribPoint(t, 1);
    strutBetween([-x, y - 0.3, z], [x, y - 0.3, z], [0.4, 0.4], whiteStone);
  }
  // Keep generic blocks and park trees off the plaza, the walk and the
  // landings; strike the canopy, the wall blocks and the arch crown.
  clearSite(0, 0, 26, 26);
  clearSite(BRIDGE[0] / 2, (WALK_FROM + WALK_TO) / 2, 9, (WALK_TO - WALK_FROM) / 2 + 2);
  solid(0, 0, 13, APEX);
  solid(BRIDGE[0], BRIDGE[1], 3.5, DECK + RISE + 0.8);
  solidBox(BRIDGE[0], BRIDGE[1], 4, 31, DECK);
  perchTarget = [0.01, 0];
  return { colliderTop, perchTarget };
}
