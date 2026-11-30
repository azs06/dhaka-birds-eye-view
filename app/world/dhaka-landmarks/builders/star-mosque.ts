import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildStarMosque(ctx: LandmarkBuildContext) {
  const {
    group, addBox, marble, whiteStone, pinkTrim, pointedArch, archDark, addCylinder, domeProfile, addLathe, starTile,
    starBlue, addFinial, solid, lawn, poolTurquoise, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Star Mosque (Tara Masjid), Armanitola: a brilliant white hall covered
  // in blue star tile, five domes in a row along its back half (large,
  // small, large alternating), an eleven-arch verandah facing east, slim
  // domed corner turrets over a merlon parapet, and the star-shaped
  // turquoise pool in the white marble courtyard. OSM 245019710 is 20 × 12 m;
  // built at 1.3× against the 4–7 storey Armanitola blocks. Local +Z faces
  // east, +X north.
  const S = 1.3;
  const WALL = 7.5;
  const HALL_X = 21.4;
  const DEPTH = 12;
  const ROOF = WALL + 0.35;
  const DOME_Z = -2.2;
  const m = new THREE.Group();
  m.scale.setScalar(S);
  group.add(m);
  const starDotGeometry = new THREE.OctahedronGeometry(0.2, 0);
  colliderTop = (ROOF + 0.7) * S;
  addBox(m, [HALL_X + 1.4, 0.45, DEPTH + 1.4], [0, 0.225, 0], marble);
  addBox(m, [HALL_X, WALL, DEPTH], [0, WALL / 2, 0], whiteStone);
  // The mihrab bay projecting from the back (west) wall.
  addBox(m, [3.2, 6.2, 1.2], [0, 3.1, -DEPTH / 2 - 0.6], whiteStone);
  // Roof slab, the pale pink floral frieze and a merlon parapet all round.
  addBox(m, [HALL_X + 0.3, 0.35, DEPTH + 0.3], [0, WALL + 0.175, 0], whiteStone);
  addBox(m, [HALL_X + 0.12, 0.45, 0.12], [0, WALL - 0.75, DEPTH / 2 + 0.06], pinkTrim);
  addBox(m, [HALL_X + 0.12, 0.3, 0.12], [0, 5.25, DEPTH / 2 + 0.06], pinkTrim);
  for (let x = -HALL_X / 2 + 0.45; x <= HALL_X / 2 - 0.4; x += 0.9) {
    for (const z of [-DEPTH / 2 - 0.02, DEPTH / 2 + 0.02]) addBox(m, [0.5, 0.7, 0.26], [x, ROOF + 0.35, z], whiteStone);
  }
  for (let z = -DEPTH / 2 + 0.9; z <= DEPTH / 2 - 0.8; z += 0.9) {
    for (const x of [-HALL_X / 2 - 0.02, HALL_X / 2 + 0.02]) addBox(m, [0.26, 0.7, 0.5], [x, ROOF + 0.35, z], whiteStone);
  }
  // East verandah: eleven pointed arches on star-tiled piers.
  const BAY = HALL_X / 11;
  for (let bay = 0; bay < 11; bay++) {
    const arch = new THREE.Mesh(pointedArch(BAY - 0.6, 4.1), archDark);
    arch.position.set(-HALL_X / 2 + BAY * (bay + 0.5), 0.45, DEPTH / 2 + 0.05);
    m.add(arch);
  }
  for (let pier = 0; pier <= 11; pier++) {
    addBox(m, [0.5, 4.7, 0.36], [-HALL_X / 2 + BAY * pier, 0.45 + 2.35, DEPTH / 2 + 0.18], whiteStone);
  }
  // Blind arched windows on the end walls.
  for (const side of [-1, 1]) {
    for (const z of [-3.4, 0, 3.4]) {
      const blind = new THREE.Mesh(pointedArch(1.3, 2.8), archDark);
      blind.position.set(side * (HALL_X / 2 + 0.05), 1.6, z);
      blind.rotation.y = side * Math.PI / 2;
      m.add(blind);
    }
  }
  // Five onion domes on short drums along the back half, north to south:
  // small, large, small, large, small.
  for (const [x, radius, rise, finial] of [
    [9.2, 1.65, 2.3, 0.5], [4.9, 2.55, 3.2, 0.8], [0, 1.75, 2.4, 0.55], [-4.9, 2.55, 3.2, 0.8], [-9.2, 1.65, 2.3, 0.5],
  ] as const) {
    const drum = radius > 2 ? 0.9 : 0.7;
    addCylinder(m, radius + 0.08, radius + 0.12, drum, [x, ROOF + drum / 2, DOME_Z], whiteStone, 14);
    addCylinder(m, radius + 0.3, radius + 0.3, 0.28, [x, ROOF + drum - 0.05, DOME_Z], pinkTrim, 14);
    const profile = domeProfile(radius, rise, 0.16, 10);
    addLathe(m, profile, 14, [x, ROOF + drum, DOME_Z], starTile);
    // The blue stars, big enough to speckle the dome from a passing bird.
    for (let step = 1; step <= 8; step += 1.5) {
      const [ringRadius, ringY] = profile[Math.round(step)];
      const count = Math.max(4, Math.round(ringRadius * 3.4));
      for (let index = 0; index < count; index++) {
        const angle = ((index + (step % 3) * 0.5) / count) * Math.PI * 2;
        const dot = new THREE.Mesh(starDotGeometry, starBlue);
        dot.position.set(x + Math.sin(angle) * (ringRadius + 0.04), ROOF + drum + ringY, DOME_Z + Math.cos(angle) * (ringRadius + 0.04));
        m.add(dot);
      }
    }
    addFinial(m, [x, ROOF + drum + rise - 0.25, DOME_Z], finial, whiteStone);
    solid(x * S, DOME_Z * S, radius * S, (ROOF + drum + rise) * S);
  }
  // Slim octagonal turrets: full height at the four corners, and shorter
  // ones rising from the parapet between them, each under a mini dome.
  const turret = (x: number, z: number, base: number, top: number, radius: number) => {
    addCylinder(m, radius, radius * 1.1, top - base, [x, base + (top - base) / 2, z], whiteStone, 8);
    addCylinder(m, radius * 1.45, radius * 1.45, 0.22, [x, top - 0.1, z], pinkTrim, 8);
    addLathe(m, domeProfile(radius * 1.2, radius * 1.9, 0.12, 6), 8, [x, top, z], starTile);
    addFinial(m, [x, top + radius * 1.6, z], radius * 0.55, whiteStone);
  };
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) turret(sx * (HALL_X / 2 + 0.1), sz * (DEPTH / 2 + 0.1), 0.45, ROOF + 2.4, 0.45);
    for (const x of [3.9, 7.8]) turret(sx * x, DEPTH / 2 - 0.05, ROOF, ROOF + 1.9, 0.3);
    turret(sx * 7.8, -DEPTH / 2 + 0.05, ROOF, ROOF + 1.9, 0.3);
  }
  // The white marble courtyard to the east, with two grass panels and the
  // five-pointed star pool.
  addBox(m, [28, 0.2, 18.6], [0, 0.1, 15.3], marble);
  for (const side of [-1, 1]) addBox(m, [7.5, 0.08, 3.6], [side * 8.6, 0.24, 10.6], lawn).castShadow = false;
  const star = (outer: number, inner: number) => {
    const points: THREE.Vector2[] = [];
    for (let index = 0; index < 10; index++) {
      const angle = (index / 10) * Math.PI * 2;
      const radius = index % 2 === 0 ? outer : inner;
      points.push(new THREE.Vector2(Math.sin(angle) * radius, Math.cos(angle) * radius));
    }
    return points;
  };
  const rim = new THREE.Shape(star(4.2, 2.0));
  rim.holes.push(new THREE.Path(star(3.5, 1.55)));
  const rimGeometry = new THREE.ExtrudeGeometry(rim, { depth: 0.55, bevelEnabled: false, curveSegments: 1 });
  rimGeometry.rotateX(-Math.PI / 2);
  const pool = new THREE.Mesh(rimGeometry, marble);
  pool.position.set(-1.2, 0.2, 19);
  m.add(pool);
  const poolWater = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(star(3.55, 1.6))), poolTurquoise);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(-1.2, 0.42, 19);
  m.add(poolWater);
  clearSite(0, 8.5 * S, 16 * S, 17 * S);
  perchTarget = [4.9 * S, DOME_Z * S];
  return { colliderTop, perchTarget };
}
