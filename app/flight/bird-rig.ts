import * as THREE from "three";

type WingChain = {
  shoulder: THREE.Object3D;
  forearm: THREE.Object3D;
  hand: THREE.Object3D;
  tipAnchor: THREE.Object3D;
};
type BirdRigJoints = {
  body: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  head: THREE.Object3D | null;
  tail: THREE.Object3D | null;
  wingL: WingChain | null;
  wingR: WingChain | null;
};
const emptyRigJoints = (): BirdRigJoints => ({
  body: null,
  neck: null,
  head: null,
  tail: null,
  wingL: null,
  wingR: null,
});
const buildWingChain = (model: THREE.Object3D, suffix: "L" | "R", side: -1 | 1): WingChain | null => {
  // GLTFLoader sanitises the dots in the exported joint names.
  const shoulder = model.getObjectByName(`WingJoint${suffix}`);
  const forearm = model.getObjectByName(`ForearmJoint${suffix}`);
  const hand = model.getObjectByName(`HandJoint${suffix}`);
  if (!shoulder || !forearm || !hand) return null;
  // Find the outermost primary feather tip in HandJoint space so wingtip
  // trails sit right on each species' actual wingtip regardless of span.
  let bestExtent = -Infinity;
  const tipPos = new THREE.Vector3(side * 2.6, -0.06, 0.7);
  for (const child of hand.children) {
    if (!(child instanceof THREE.Mesh)) continue;
    const pos = child.geometry.getAttribute("position");
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const extent = vx * side;
      if (extent > bestExtent) {
        bestExtent = extent;
        tipPos.set(vx, pos.getY(i), pos.getZ(i));
      }
    }
  }
  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.copy(tipPos);
  hand.add(tipAnchor);
  return { shoulder, forearm, hand, tipAnchor };
};

const disposeBirdModel = (model: THREE.Object3D) => {
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    // The tone ramp is shared by every bird, so it is not released here.
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
  });
};

export { buildWingChain, disposeBirdModel, emptyRigJoints };
export type { BirdRigJoints, WingChain };
