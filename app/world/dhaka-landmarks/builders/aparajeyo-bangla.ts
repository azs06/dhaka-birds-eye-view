import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildAparajeyoBangla(ctx: LandmarkBuildContext) {
  const {
    addCylinder, group, plazaBrick, addArcSlab, addBox, concrete, paleConcrete, addLandmarkTree, landmarkCanopy,
    landmarkLightCanopy, toLocal, solidBox, skyGlass, clearSite, solid,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Aparajeyo Bangla (Syed Abdullah Khalid, 1979), Dhaka University: three
  // pale concrete Liberation War figures on a two-tier pedestal, facing
  // south down the campus road from the Arts Faculty (Kala Bhaban). Seen
  // from the front, left to right: the nurse in a sari with a first-aid
  // box, the tallest bare-chested fighter holding his rifle upright, and
  // the fighter with a rifle across his body. Built 1.5× on a round brick
  // plaza under shade trees, with the long white, blue-banded Arts
  // building behind. Local +Z faces south, +X east.
  const S = 1.5;
  colliderTop = 3.6;
  addCylinder(group, 11, 11, 0.16, [0, 0.08, 0], plazaBrick, 28).castShadow = false;
  addArcSlab(group, 10.6, 11.4, 0, Math.PI * 2, 0, 0.45, plazaBrick, 28);
  // Brick path out to the road in front.
  addBox(group, [5, 0.14, 14], [0, 0.07, 17], plazaBrick).castShadow = false;
  // Pedestal: a low slab, then a truncated pyramid with flat faces.
  addBox(group, [10 * S, 0.6 * S, 7 * S], [0, 0.3 * S, 0], concrete);
  const frustum = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.79, Math.SQRT1_2, 1, 4, 1).toNonIndexed();
  frustum.rotateY(Math.PI / 4);
  frustum.computeVertexNormals();
  const pyramid = new THREE.Mesh(frustum, concrete);
  pyramid.scale.set(8 * S, 1.6 * S, 5.5 * S);
  pyramid.position.set(0, (0.6 + 0.8) * S, 0);
  pyramid.castShadow = true;
  group.add(pyramid);
  const BASE = 2.2 * S;
  addBox(group, [5.6 * S, 0.25 * S, 3.4 * S], [0, BASE + 0.12 * S, 0], paleConcrete);
  // A stocky standing figure `height` tall, built in a 1.8 m body frame:
  // merged legs, a broad torso and shoulders, a round head, and (for the
  // fighters) a rifle in the same pale stone as the rest of the group.
  const headGeometry = new THREE.SphereGeometry(0.15, 8, 6);
  const figure = (x: number, z: number, height: number, turn: number, kind: "nurse" | "upright" | "across") => {
    const body = new THREE.Group();
    body.position.set(x, BASE + 0.25 * S, z);
    body.rotation.y = turn;
    // Broadened, so the group still reads as three figures from the air.
    body.scale.set((height / 1.8) * 1.2, height / 1.8, (height / 1.8) * 1.2);
    group.add(body);
    if (kind === "nurse") {
      // Sari: a long tapered skirt, the bodice, the drape over one shoulder,
      // and the first-aid box held at her right hip.
      addCylinder(body, 0.24, 0.34, 1.02, [0, 0.51, 0], paleConcrete, 8);
      addBox(body, [0.5, 0.54, 0.3], [0, 1.27, 0], paleConcrete);
      addBox(body, [0.6, 0.14, 0.3], [0, 1.5, 0], paleConcrete);
      addBox(body, [0.18, 0.72, 0.32], [0.1, 1.12, 0.02], paleConcrete).rotation.z = 0.35;
      addBox(body, [0.3, 0.24, 0.22], [-0.38, 0.9, 0.08], paleConcrete);
    } else {
      // Legs as one tapered block, a belt line, the bare torso and shoulders.
      addBox(body, [0.44, 0.94, 0.28], [0, 0.47, 0], paleConcrete);
      addBox(body, [0.56, 0.14, 0.31], [0, 0.98, 0], paleConcrete);
      addBox(body, [0.66, 0.5, 0.34], [0, 1.3, 0], paleConcrete);
      addBox(body, [0.76, 0.14, 0.34], [0, 1.52, 0], paleConcrete);
    }
    addCylinder(body, 0.07, 0.08, 0.12, [0, 1.62, 0], paleConcrete, 6);
    const head = new THREE.Mesh(headGeometry, paleConcrete);
    head.position.set(0, 1.74, 0.01);
    head.scale.set(1, 1.15, 1);
    head.castShadow = true;
    body.add(head);
    for (const side of [-1, 1]) {
      const arm = addBox(body, [0.15, 0.66, 0.17], [side * (kind === "nurse" ? 0.33 : 0.42), 1.2, 0], paleConcrete);
      arm.rotation.z = side * 0.06;
    }
    if (kind === "upright") {
      // Rifle held upright by his left side, muzzle above the shoulder.
      addBox(body, [0.06, 0.95, 0.07], [0.5, 1.22, 0.07], paleConcrete);
    } else if (kind === "across") {
      // Rifle across the body, stock low at his right, muzzle up past the left shoulder.
      const rifle = addBox(body, [0.06, 0.98, 0.09], [0.08, 1.16, 0.2], paleConcrete);
      rifle.rotation.z = -0.9;
      addBox(body, [0.11, 0.26, 0.1], [-0.24, 0.94, 0.2], paleConcrete).rotation.z = -0.9;
    }
  };
  // Shoulder to shoulder, as in the sculpture.
  figure(-1.75 * S, -0.1, 4.6 * S, 0.12, "nurse");
  figure(0, 0.25, 5.5 * S, 0, "upright");
  figure(1.8 * S, -0.05, 5.0 * S, -0.1, "across");
  // Shade trees ringing the plaza, open to the front.
  for (let tree = 0; tree < 7; tree++) {
    const angle = Math.PI * 0.45 + (tree / 6) * Math.PI * 1.1;
    addLandmarkTree(group, Math.sin(angle) * 16, Math.cos(angle) * 16, 4.4, 6.5, tree % 2 ? landmarkCanopy : landmarkLightCanopy);
  }
  // Kala Bhaban (Arts Faculty, OSM 1152392502, 154 × 77 m, six storeys):
  // a white concrete frame with pale-blue spandrel bands, wings round a
  // row of courtyards. Its south front stands ~8 m behind the statue.
  const [artsX, artsZ] = toLocal(23.734223, 90.392795);
  const ARTS_H = 20;
  const wing = (x: number, z: number, w: number, d: number) => {
    addBox(group, [w, ARTS_H, d], [artsX + x, ARTS_H / 2, artsZ + z], paleConcrete);
    addBox(group, [w - 0.6, 0.1, d - 0.6], [artsX + x, ARTS_H + 0.05, artsZ + z], concrete).castShadow = false;
    solidBox(artsX + x, artsZ + z, w / 2, d / 2, ARTS_H);
  };
  wing(0, 31.5, 154, 14);
  wing(0, -31.5, 154, 14);
  for (const x of [-70, -35, 0, 35, 70]) wing(x, 0, 14, 49);
  for (let floor = 0; floor < 5; floor++) {
    const y = 4.4 + floor * 3.3;
    addBox(group, [154.4, 1.2, 0.3], [artsX, y, artsZ + 38.62], skyGlass);
    addBox(group, [154.4, 1.2, 0.3], [artsX, y, artsZ - 38.62], skyGlass);
  }
  clearSite(0, 4, 13, 14);
  solid(0, 0, 4, BASE + 5.8 * S);
  perchTarget = [0.01, 0.25];
  return { colliderTop, perchTarget };
}
