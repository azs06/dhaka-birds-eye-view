import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildNationalMuseum(ctx: LandmarkBuildContext) {
  const {
    addBox, group, canopyBeige, solidBox, boardConcrete, archDark, addCylinder, addCone, pink, plazaBrick,
    landmarkCanopy, landmarkLightCanopy, addLandmarkTree, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Bangladesh National Museum (Shahbagh, 1983): a 97 × 95 m ring of
  // four-storey fawn concrete wings round an open court, each wing roofed
  // by a row of grey barrel vaults running across it, whose half-round ends
  // make the scalloped skyline with a dark glazed lunette in each. Slim
  // pilasters every vault, two slot-window bands, and a recessed ground
  // colonnade; the pink entrance canopy faces east onto a brick forecourt,
  // and a lower block with a skylight stands in the court. Local +Z faces
  // east, +X north.
  const HALF_X = 47.5;
  const HALF_Z = 48.5;
  const WING = 18;
  const BODY = 20;
  boundsCollider = false;
  perchTarget = [3.39, HALF_Z - WING / 2];
  // East and west wings run the full 95 m; the north and south wings sit between.
  const wings: Array<{ x: number; z: number; hx: number; hz: number; acrossX: boolean }> = [
    { x: 0, z: HALF_Z - WING / 2, hx: HALF_X, hz: WING / 2, acrossX: false },
    { x: 0, z: -HALF_Z + WING / 2, hx: HALF_X, hz: WING / 2, acrossX: false },
    { x: HALF_X - WING / 2, z: 0, hx: WING / 2, hz: HALF_Z - WING, acrossX: true },
    { x: -HALF_X + WING / 2, z: 0, hx: WING / 2, hz: HALF_Z - WING, acrossX: true },
  ];
  for (const wing of wings) {
    // Upper floors over a ground storey set back behind the pilasters.
    addBox(group, [wing.hx * 2, BODY - 4.5, wing.hz * 2], [wing.x, 4.5 + (BODY - 4.5) / 2, wing.z], canopyBeige);
    addBox(group, [wing.hx * 2 - 4, 4.6, wing.hz * 2 - 4], [wing.x, 2.3, wing.z], canopyBeige);
    solidBox(wing.x, wing.z, wing.hx, wing.hz, BODY + 3.4);
    // The vaults run across the wing (along its short side), repeated along it.
    const length = wing.acrossX ? wing.hz * 2 : wing.hx * 2;
    const count = Math.round(length / 6.7);
    const span = length / count;
    const depth = wing.acrossX ? wing.hx * 2 : wing.hz * 2;
    const vault = new THREE.CylinderGeometry(span / 2 - 0.08, span / 2 - 0.08, depth + 0.6, 8, 1, false, -Math.PI / 2, Math.PI);
    vault.rotateX(-Math.PI / 2);
    const lunette = new THREE.CircleGeometry(span / 2 - 0.9, 8, 0, Math.PI);
    for (let index = 0; index < count; index++) {
      const along = -length / 2 + span * (index + 0.5);
      const mesh = new THREE.Mesh(vault, boardConcrete);
      mesh.position.set(wing.acrossX ? wing.x : along, BODY, wing.acrossX ? along : wing.z);
      mesh.rotation.y = wing.acrossX ? Math.PI / 2 : 0;
      group.add(mesh);
      // A dark lunette in each vault end on the outer face.
      const outward = wing.acrossX ? Math.sign(wing.x) : Math.sign(wing.z);
      const pane = new THREE.Mesh(lunette, archDark);
      pane.rotation.set(0, wing.acrossX ? (outward > 0 ? Math.PI / 2 : -Math.PI / 2) : (outward > 0 ? 0 : Math.PI), 0);
      const face = (wing.acrossX ? HALF_X : HALF_Z) + 0.36;
      pane.position.set(wing.acrossX ? outward * face : along, BODY + 0.15, wing.acrossX ? along : outward * face);
      group.add(pane);
    }
  }
  // Outer facades: a pilaster under every vault joint, and two slot-window bands.
  const facades: Array<{ axis: "x" | "z"; sign: number; half: number; length: number }> = [
    { axis: "z", sign: 1, half: HALF_Z, length: HALF_X * 2 },
    { axis: "z", sign: -1, half: HALF_Z, length: HALF_X * 2 },
    { axis: "x", sign: 1, half: HALF_X, length: HALF_Z * 2 },
    { axis: "x", sign: -1, half: HALF_X, length: HALF_Z * 2 },
  ];
  for (const facade of facades) {
    const pilasters = Math.round(facade.length / 6.7);
    // The north and south faces leave their corner pilasters to the east and west faces.
    for (let index = facade.axis === "x" ? 1 : 0; index <= (facade.axis === "x" ? pilasters - 1 : pilasters); index++) {
      const along = -facade.length / 2 + (facade.length / pilasters) * index;
      const [x, z] = facade.axis === "z" ? [along, facade.sign * (facade.half + 0.25)] : [facade.sign * (facade.half + 0.25), along];
      addBox(group, [0.7, BODY, 0.7], [x, BODY / 2, z], canopyBeige);
    }
    for (const y of [11, 15]) {
      const [x, z] = facade.axis === "z" ? [0, facade.sign * (facade.half + 0.04)] : [facade.sign * (facade.half + 0.04), 0];
      addBox(group, facade.axis === "z" ? [facade.length - 2, 0.9, 0.1] : [0.1, 0.9, facade.length - 2], [x, y, z], archDark);
    }
  }
  // The block in the court: a squat octagon with a flat roof and a skylight.
  const core = addCylinder(group, 1, 1, 17, [0, 8.5, 0], canopyBeige, 8);
  core.scale.set(18, 1, 27);
  const skylight = addCone(group, 13, 3, [0, 18.5, 0], boardConcrete, 4);
  skylight.rotation.y = Math.PI / 4;
  solidBox(0, 0, 18, 27, 18.4);
  // East entrance: the flat pink canopy, the statue and the brick forecourt.
  addBox(group, [18, 0.7, 5.5], [0, 4.6, HALF_Z + 2.6], pink);
  addBox(group, [18.4, 1.3, 0.3], [0, 5.4, HALF_Z + 5.3], pink);
  for (const x of [-8, 8]) addBox(group, [0.6, 4.3, 0.6], [x, 2.15, HALF_Z + 5], canopyBeige);
  addBox(group, [2.2, 1.6, 2.2], [0, 0.8, HALF_Z + 11], canopyBeige);
  addCylinder(group, 0.45, 0.55, 3.4, [0, 3.3, HALF_Z + 11], boardConcrete, 6);
  addBox(group, [44, 0.12, 34], [0, 0.06, HALF_Z + 17], plazaBrick).castShadow = false;
  for (const [tx, tz, mat] of [
    [-30, HALF_Z + 12, landmarkCanopy],
    [30, HALF_Z + 12, landmarkLightCanopy],
    [-30, HALF_Z + 26, landmarkLightCanopy],
    [30, HALF_Z + 26, landmarkCanopy],
  ] as const) {
    addLandmarkTree(group, tx, tz, 5.2, 6.4, mat);
  }
  clearSite(0, 0, HALF_X - WING, HALF_Z - WING);
  clearSite(0, HALF_Z + 17, 24, 18);
  return { perchTarget, boundsCollider };
}
