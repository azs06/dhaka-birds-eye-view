import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildThreeLeadersMausoleum(ctx: LandmarkBuildContext) {
  const {
    addBox, group, roofTerrace, lawn, addPalm, terracotta, marble, paleConcrete, solid, toLocal, landmark,
    addCylinder, addLathe, domeProfile, addCone, recess, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Mausoleum of Three Leaders (OSM 296802766): three white hyperbolic-
  // paraboloid shells in a row over the graves, each four tall pointed
  // "petals" that stand on four feet at the diagonals and sweep up to
  // sharp tips, so side on they read as a row of tall pointed arches and
  // from the air as three four-petal flowers. They stand on a 60 × 33 m
  // plinth with a pink-red border round a white marble field, broad
  // stairs front and back, in a paved garden of lawn beds and palm rows.
  // The small three-domed Haji Khwaja Shahbaz mosque stands to the NE.
  // Local +Z faces WSW (257°); the row runs along local X (+X is SSE).
  colliderTop = 1.3;
  const PLINTH = 1.2;
  // The paved garden court, its lawn beds and palm rows.
  addBox(group, [82, 0.1, 60], [0, 0.05, 0], roofTerrace).castShadow = false;
  for (const side of [-1, 1]) {
    for (const x of [-27, -15, 15, 27]) addBox(group, [7, 0.16, 3.4], [x, 0.12, side * 22.5], lawn).castShadow = false;
    addBox(group, [5, 0.16, 18], [side * 37, 0.12, 0], lawn).castShadow = false;
    addBox(group, [9, 0.16, 4], [side * 37, 0.12, 22], lawn).castShadow = false;
    addBox(group, [9, 0.16, 4], [side * 37, 0.12, -22], lawn).castShadow = false;
  }
  for (let z = -26; z <= 26; z += 6.5) addPalm(group, -39.5, z, 9 + ((z * 7) % 3), 0.06, z);
  for (let x = -30; x <= 30; x += 10) addPalm(group, x, 28.5, 8.5 + ((x * 3) % 2), 0.07, x);
  for (let z = -20; z <= 20; z += 10) addPalm(group, 39.5, z, 9, 0.05, z * 2);
  // The plinth: a pink-red sandstone border round the marble field, with
  // a grid of joints, and stairs on both long sides and both ends.
  addBox(group, [60, PLINTH, 33], [0, PLINTH / 2, 0], terracotta);
  addBox(group, [53, 0.08, 26], [0, PLINTH + 0.04, 0], marble);
  for (let x = -22; x <= 22; x += 4.4) addBox(group, [0.16, 0.05, 26], [x, PLINTH + 0.1, 0], roofTerrace).castShadow = false;
  for (let z = -8.6; z <= 8.6; z += 4.3) addBox(group, [53, 0.05, 0.16], [0, PLINTH + 0.1, z], roofTerrace).castShadow = false;
  for (let step = 0; step < 3; step++) {
    const h = PLINTH - step * 0.4;
    for (const side of [-1, 1]) {
      addBox(group, [15, h, 1.1], [0, h / 2, side * (17.05 + step * 1.1)], paleConcrete);
      addBox(group, [1.1, h, 6], [side * (30.55 + step * 1.1), h / 2, 0], paleConcrete);
    }
  }
  // The three graves, pale marble chests under the shells.
  for (const x of [-15, 0, 15]) addBox(group, [1.4, 0.8, 2.8], [x, PLINTH + 0.4, 0], marble);
  // Shells. Each petal is a Coons patch bounded by two valley creases
  // (from the crown down to the feet at the diagonals) and two arch edges
  // (from the feet up to the tip, springing vertically and bowing out).
  const N = 8;
  const FOOT = 4.9;
  const CROWN = PLINTH + 7.5;
  const TIP = PLINTH + 12;
  const BOW = 2.6;
  const shellTop: number[] = [];
  const shellIndex: number[] = [];
  type V3 = [number, number, number];
  const petal = (cx: number, ax: number, az: number, reach: number) => {
    const px = -az;
    const pz = ax;
    const C: V3 = [cx, CROWN, 0];
    const T: V3 = [cx + ax * reach, TIP, az * reach];
    const foot = (side: number): V3 => [cx + (ax + side * px) * FOOT, PLINTH, (az + side * pz) * FOOT];
    const Fl = foot(-1);
    const Fr = foot(1);
    const crease = (F: V3, u: number): V3 => [C[0] + (F[0] - C[0]) * u, PLINTH + (CROWN - PLINTH) * Math.cos((u * Math.PI) / 2), C[2] + (F[2] - C[2]) * u];
    const arch = (F: V3, side: number, u: number): V3 => {
      const k = 1 - Math.cos((u * Math.PI) / 2);
      const bow = BOW * Math.sin(u * Math.PI) * side;
      return [F[0] + (T[0] - F[0]) * k + px * bow, PLINTH + (TIP - PLINTH) * u, F[2] + (T[2] - F[2]) * k + pz * bow];
    };
    const at = (s: number, t: number): V3 => {
      const c0 = crease(Fl, s);
      const c1 = arch(Fr, 1, s);
      const d0 = crease(Fr, t);
      const d1 = arch(Fl, -1, t);
      const out: V3 = [0, 0, 0];
      for (let axis = 0; axis < 3; axis++) {
        out[axis] = (1 - t) * c0[axis] + t * c1[axis] + (1 - s) * d0[axis] + s * d1[axis]
          - ((1 - s) * (1 - t) * C[axis] + s * (1 - t) * Fl[axis] + (1 - s) * t * Fr[axis] + s * t * T[axis]);
      }
      return out;
    };
    // Wind every petal so its front face looks up out of the scoop.
    const a = at(0.55, 0.5), b = at(0.45, 0.5), c = at(0.5, 0.55), d = at(0.5, 0.45);
    const ux = a[0] - b[0], uz = a[2] - b[2];
    const vx = c[0] - d[0], vz = c[2] - d[2];
    // (d/ds × d/dt).y > 0: wind s before t.
    const flip = uz * vx - ux * vz > 0;
    const base = shellTop.length / 3;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) shellTop.push(...at(i / N, j / N));
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const p00 = base + i * (N + 1) + j;
        const p10 = p00 + N + 1;
        if (flip) shellIndex.push(p00, p10, p00 + 1, p10, p10 + 1, p00 + 1);
        else shellIndex.push(p00, p00 + 1, p10, p10, p00 + 1, p10 + 1);
      }
    }
  };
  const UNITS = [-15, 0, 15];
  for (const cx of UNITS) {
    petal(cx, 0, 1, 10.5);
    petal(cx, 0, -1, 10.5);
    petal(cx, 1, 0, cx === 15 ? 10 : 7.5);
    petal(cx, -1, 0, cx === -15 ? 10 : 7.5);
  }
  const shellGeometry = new THREE.BufferGeometry();
  shellGeometry.setAttribute("position", new THREE.Float32BufferAttribute(shellTop, 3));
  shellGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((shellTop.length / 3) * 2).fill(0), 2));
  shellGeometry.setIndex(shellIndex);
  shellGeometry.computeVertexNormals();
  // The underside: the same surface 0.18 m lower along its normal, wound
  // the other way, so the thin shell shows from above and from below.
  const normals = shellGeometry.getAttribute("normal");
  const under: number[] = [];
  for (let index = 0; index < shellTop.length / 3; index++) {
    under.push(
      shellTop[index * 3] - normals.getX(index) * 0.18,
      shellTop[index * 3 + 1] - normals.getY(index) * 0.18,
      shellTop[index * 3 + 2] - normals.getZ(index) * 0.18,
    );
  }
  const underIndex: number[] = [];
  for (let index = 0; index < shellIndex.length; index += 3) underIndex.push(shellIndex[index], shellIndex[index + 2], shellIndex[index + 1]);
  const underGeometry = new THREE.BufferGeometry();
  underGeometry.setAttribute("position", new THREE.Float32BufferAttribute(under, 3));
  underGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((under.length / 3) * 2).fill(0), 2));
  underGeometry.setIndex(underIndex);
  underGeometry.computeVertexNormals();
  for (const geometry of [shellGeometry, underGeometry]) {
    const mesh = new THREE.Mesh(geometry, paleConcrete);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const cx of UNITS) solid(cx, 0, 8, TIP + 0.4);
  // Haji Khwaja Shahbaz's mosque (1679, OSM 297592460), in world axes:
  // a 20 × 8 m prayer hall, long side N–S, three ribbed terracotta domes,
  // octagonal corner turrets and three arched doors facing east.
  const [mx, mz] = toLocal(23.729302, 90.40032);
  const mosque = new THREE.Group();
  mosque.position.set(mx, 0, mz);
  mosque.rotation.y = -landmark.heading;
  group.add(mosque);
  addBox(mosque, [9, 0.6, 21], [0, 0.3, 0], terracotta);
  addBox(mosque, [8, 6.4, 20], [0, 3.6, 0], paleConcrete);
  addBox(mosque, [8.4, 0.5, 20.4], [0, 6.6, 0], paleConcrete);
  for (const z of [-6.4, 0, 6.4]) {
    const r = z === 0 ? 2.9 : 2.4;
    addCylinder(mosque, r, r, 1.2, [0, 7.4, z], paleConcrete, 12);
    addLathe(mosque, domeProfile(r, r * 1.15, 0.1, 6), 12, [0, 8, z], terracotta, true);
    addCone(mosque, 0.16, 1.8, [0, 8.9 + r * 1.15, z], paleConcrete, 5);
    addBox(mosque, [0.2, z === 0 ? 3.6 : 3, z === 0 ? 2 : 1.7], [4.05, 2.8, z], recess);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCylinder(mosque, 0.55, 0.6, 9, [sx * 4, 4.5, sz * 10], paleConcrete, 8);
  solid(mx, mz, 10, 11);
  // Keep the garden, its approach and the mosque clear of the city.
  clearSite(0, 0, 42, 31);
  clearSite(mx, mz, 13, 12);
  // The tip of the middle shell's front petal.
  perchTarget = [0, 9.2];
  return { colliderTop, perchTarget };
}
