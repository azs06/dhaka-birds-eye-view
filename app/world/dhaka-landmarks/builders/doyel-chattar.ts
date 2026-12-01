import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildDoyelChattar(ctx: LandmarkBuildContext) {
  const {
    addCylinder, group, lawn, addLathe, poolTurquoise, accent, whiteStone, concrete, recess, addCone, addBox, solid,
    clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Doyel Chattar: two black-and-white magpie-robins (doyel, the national
  // bird) with long wings swept up in a V, on a pale lens-shaped disc
  // carried on short posts over a round sky-blue basin with a yellow base
  // band and white coping, in a lawn island inside the roundabout. ×1.3.
  // Local +Z is where the beaks point (NW).
  colliderTop = 1.8;
  addCylinder(group, 14, 14, 0.12, [0, 0.06, 0], lawn, 32);
  addLathe(group, [[9.1, 0.35], [9.1, 1.56], [8.5, 1.56], [8.5, 0.95]], 40, [0, 0, 0], poolTurquoise);
  addLathe(group, [[9.18, 0.05], [9.18, 0.4]], 40, [0, 0, 0], accent);
  addLathe(group, [[9.25, 1.5], [9.25, 1.72], [8.42, 1.72], [8.42, 1.5]], 40, [0, 0, 0], whiteStone);
  addCylinder(group, 8.55, 8.55, 0.2, [0, 1, 0], poolTurquoise, 32);
  // The lens disc on short posts, lifted clear of the coping.
  for (const x of [-1.8, 1.8]) addCylinder(group, 0.6, 0.6, 1.7, [x, 1.9, 0], poolTurquoise, 10);
  addLathe(group, [[0.01, 2.65], [4.9, 2.9], [4.95, 3.15], [0.01, 3.4]], 28, [0, 0, 0], concrete);
  // Each wing is a long blade, broad at the root and pointed at the tip,
  // its broad face turned mostly to the front, with a white stripe along
  // the leading edge. The left wing is the mirror image of the right.
  const blade = (points: Array<[number, number]>, mirror: boolean, depth: number) => {
    const shape = new THREE.Shape();
    points.forEach(([x, y], index) => (index === 0 ? shape.moveTo(x, mirror ? -y : y) : shape.lineTo(x, mirror ? -y : y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geometry.translate(0, 0, -depth / 2);
    // Twisted along the span so the broad face shows from the front, the
    // sides and above, not only head-on.
    geometry.rotateX(mirror ? -0.6 : 0.6);
    return geometry;
  };
  const WING: Array<[number, number]> = [[0, -0.75], [3.2, -0.45], [4.3, 0.05], [3.4, 0.45], [0, 0.75]];
  const STRIPE: Array<[number, number]> = [[0.35, 0.36], [3.3, 0.2], [4.05, 0.08], [3.35, 0.36], [0.35, 0.6]];
  const wingGeometries = [false, true].map((mirror) => blade(WING, mirror, 0.18));
  const stripeGeometries = [false, true].map((mirror) => blade(STRIPE, mirror, 0.24));
  const bellyGeometry = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  for (const [bx, bz, turn] of [[-2.4, -0.8, 0.1], [2.4, 0.6, -0.08]] as const) {
    const bird = new THREE.Group();
    bird.position.set(bx, 3.4, bz);
    bird.rotation.y = turn;
    bird.scale.setScalar(1.8);
    group.add(bird);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), recess);
    body.scale.set(0.7, 0.8, 1.4);
    body.position.set(0, 1.15, 0);
    body.rotation.x = -0.18;
    bird.add(body);
    const belly = new THREE.Mesh(bellyGeometry, whiteStone);
    belly.scale.set(0.74, 0.9, 1.34);
    belly.position.set(0, 1.12, 0);
    belly.rotation.x = -0.18;
    bird.add(belly);
    addCylinder(bird, 0.45, 0.5, 0.5, [0, 0.25, 0], whiteStone, 10);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 7), recess);
    head.position.set(0, 1.95, 1.2);
    bird.add(head);
    addCone(bird, 0.14, 0.6, [0, 1.9, 1.85], recess, 6).rotation.x = Math.PI / 2;
    addBox(bird, [0.5, 0.14, 1.3], [0, 1.6, -1.55], recess).rotation.x = 0.55;
    for (const side of [-1, 1]) {
      const holder = new THREE.Group();
      holder.position.set(side * 0.45, 1.45, 0.1);
      holder.rotation.set(-0.1, 0, side > 0 ? 0.75 : Math.PI - 0.75);
      bird.add(holder);
      const mirror = side < 0 ? 1 : 0;
      holder.add(new THREE.Mesh(wingGeometries[mirror], recess));
      holder.add(new THREE.Mesh(stripeGeometries[mirror], whiteStone));
    }
  }
  solid(0, 0, 4, 6.9);
  clearSite(0, 0, 14, 14);
  perchTarget = [2.4, 0.6];
  return { colliderTop, perchTarget };
}
