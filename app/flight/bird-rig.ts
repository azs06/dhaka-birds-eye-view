import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type WingChain = {
  shoulder: THREE.Object3D;
  forearm: THREE.Object3D;
  hand: THREE.Object3D;
  tipAnchor: THREE.Object3D;
};
type JointPose = { joint: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 };
type BirdRigJoints = {
  body: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  head: THREE.Object3D | null;
  tail: THREE.Object3D | null;
  wingL: WingChain | null;
  wingR: WingChain | null;
  // The clip pose of every joint applyFlightPose writes, as of the last mixer update.
  clipPose: JointPose[];
};
const emptyRigJoints = (): BirdRigJoints => ({
  body: null,
  neck: null,
  head: null,
  tail: null,
  wingL: null,
  wingR: null,
  clipPose: [],
});

// The generator names side joints "WingJoint.L" and so on, but GLTFLoader passes
// every node name through PropertyBinding.sanitizeNodeName, which strips dots
// (they separate node from property in a track name), so the loaded joint is
// "WingJointL". Looking up the authored name through the same filter finds it
// whichever form the asset uses. The clips bind through that filter too.
const findBirdJoint = (model: THREE.Object3D, authoredName: string) =>
  model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(authoredName)) ?? null;

const buildWingChain = (model: THREE.Object3D, suffix: "L" | "R", side: -1 | 1): WingChain | null => {
  const shoulder = findBirdJoint(model, `WingJoint.${suffix}`);
  const forearm = findBirdJoint(model, `ForearmJoint.${suffix}`);
  const hand = findBirdJoint(model, `HandJoint.${suffix}`);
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

// Call after mergeRigidBirdParts, so the tip search reads the merged hand meshes.
const buildBirdRig = (model: THREE.Object3D): BirdRigJoints => {
  const rig: BirdRigJoints = {
    body: findBirdJoint(model, "BodyJoint"),
    neck: findBirdJoint(model, "NeckJoint"),
    head: findBirdJoint(model, "HeadJoint"),
    tail: findBirdJoint(model, "TailJoint"),
    wingL: buildWingChain(model, "L", -1),
    wingR: buildWingChain(model, "R", 1),
    clipPose: [],
  };
  const joints = [rig.body, rig.neck, rig.head, rig.tail];
  for (const wing of [rig.wingL, rig.wingR]) if (wing) joints.push(wing.shoulder, wing.forearm, wing.hand);
  for (const joint of joints) {
    if (!joint) continue;
    rig.clipPose.push({ joint, position: joint.position.clone(), quaternion: joint.quaternion.clone(), scale: joint.scale.clone() });
  }
  return rig;
};

// applyFlightPose multiplies onto whatever the mixer left in each joint, but the
// mixer only writes a property when its blended value differs from the frame
// before. Shoulder scale is constant in every clip, the forearm in Glide and
// Rest, the body in Glide, so without this the offsets compound frame after
// frame (a held dive would shrink the span 16% a frame and spin the forearm).
// Putting back the clip pose before mixer.update means an unwritten property
// still holds the clip's value, and a written one is overwritten anyway.
const restoreClipPose = (rig: BirdRigJoints) => {
  for (const pose of rig.clipPose) {
    pose.joint.position.copy(pose.position);
    pose.joint.quaternion.copy(pose.quaternion);
    pose.joint.scale.copy(pose.scale);
  }
};
const captureClipPose = (rig: BirdRigJoints) => {
  for (const pose of rig.clipPose) {
    pose.position.copy(pose.joint.position);
    pose.quaternion.copy(pose.joint.quaternion);
    pose.scale.copy(pose.joint.scale);
  }
};

// Smoothed 0–1 pose blends from the frame loop (bank is -1–1); the loop keeps
// one of these and refills it each frame.
type FlightPose = {
  dive: number;
  flare: number;
  climb: number;
  bank: number;
  inFlight: number;
  flapWeight: number;
  flapKick: number;
  strokeWave: number;
};
const postureQuat = new THREE.Quaternion();
const postureEuler = new THREE.Euler(0, 0, 0, "YXZ");

// Layer flight biomechanics over the freshly evaluated clip pose: swept M-wing
// stoop and furled tail in dives, cupped wings and fanned tail on flares and
// pull-outs, and visible downstroke body heave while climbing. Offsets are local
// to each joint and mirrored by `side` (left -1, right +1). Must run between
// captureClipPose and the next restoreClipPose.
const applyFlightPose = (rig: BirdRigJoints, pose: FlightPose) => {
  const { dive, flare, climb, bank, inFlight, flapWeight, flapKick, strokeWave } = pose;
  if (rig.body) {
    const heave = (0.09 + climb * 0.16 + flapKick * 0.1) * flapWeight * inFlight;
    rig.body.position.y += strokeWave * heave;
    postureEuler.set(strokeWave * 0.038 * flapWeight * (0.4 + climb * 0.6) * inFlight, 0, 0, "YXZ");
    rig.body.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
  }

  const d = dive * inFlight;
  const f = flare * (1 - dive * 0.5) * inFlight;
  const c = climb * inFlight;
  // Index the two wings rather than building [wing, side] tuples each frame.
  for (let wingIndex = 0; wingIndex < 2; wingIndex++) {
    const wing = wingIndex === 0 ? rig.wingL : rig.wingR;
    const side = wingIndex === 0 ? -1 : 1;
    if (!wing) continue;
    const bankTrim = bank * side * inFlight;
    postureEuler.set(
      -0.1 * d + 0.16 * f + 0.06 * c,
      -side * (0.28 * d - 0.08 * f - 0.04 * c),
      side * (-0.18 * d + 0.14 * f + 0.05 * c),
      "YXZ",
    );
    wing.shoulder.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
    wing.shoulder.scale.x *= 1 - 0.16 * d + 0.04 * f;
    wing.shoulder.scale.z *= 1 + 0.06 * d;

    postureEuler.set(0.06 * f, -side * (-0.14 * d), side * (-0.06 * d + 0.06 * f), "YXZ");
    wing.forearm.quaternion.multiply(postureQuat.setFromEuler(postureEuler));

    postureEuler.set(
      -0.08 * d + 0.12 * f,
      -side * (0.52 * d - 0.1 * f - bankTrim * 0.06),
      side * (-0.12 * d + 0.08 * f),
      "YXZ",
    );
    wing.hand.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
  }

  if (rig.tail) {
    rig.tail.scale.set(THREE.MathUtils.clamp(1 - 0.28 * d + 0.3 * f + 0.16 * c, 0.68, 1.36), 1, 1);
    postureEuler.set(
      0.24 * f + 0.1 * c - 0.06 * d - strokeWave * 0.05 * flapWeight * inFlight,
      -bank * 0.08 * inFlight,
      -bank * 0.2 * inFlight,
      "YXZ",
    );
    rig.tail.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
  }
  if (rig.neck) {
    postureEuler.set(0.05 * c - 0.06 * d + 0.04 * f, 0, 0, "YXZ");
    rig.neck.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
  }
  if (rig.head) {
    postureEuler.set(
      0.1 * c - 0.1 * d + 0.1 * f,
      bank * 0.18 * inFlight,
      -bank * 0.12 * inFlight,
      "YXZ",
    );
    rig.head.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
  }
};

type BirdPartMaterial = THREE.Material & { color?: THREE.Color; map?: THREE.Texture | null };
// `color` is the part's flat colour, or null for a merged mesh whose colours
// live in its vertices (the material must then be white with vertexColors on).
type CreateBirdPartMaterial = (source: BirdPartMaterial, color: THREE.Color | null) => THREE.Material;

const BIRD_FALLBACK_COLOR = new THREE.Color(0x1b2b2a);
const IDENTITY = new THREE.Matrix4();

const isRigidPart = (object: THREE.Object3D): object is THREE.Mesh<THREE.BufferGeometry, BirdPartMaterial> =>
  object instanceof THREE.Mesh
  && !(object instanceof THREE.SkinnedMesh)
  && !(object instanceof THREE.InstancedMesh)
  && !Array.isArray(object.material)
  && object.children.length === 0
  && object.geometry.groups.length === 0
  && Object.keys(object.geometry.morphAttributes).length === 0
  && object.matrix.equals(IDENTITY);

// mergeGeometries logs and returns null on mismatched layouts; checking first
// keeps an odd part quietly on its own instead of printing an error.
const attributeLayout = (geometry: THREE.BufferGeometry) => [
  geometry.index ? "indexed" : "plain",
  ...Object.entries(geometry.attributes)
    .filter(([name]) => name !== "color")
    .map(([name, attribute]) => `${name}:${attribute.itemSize}:${attribute.normalized}:${attribute.array.constructor.name}`)
    .sort(),
].join("|");

// The generator already merges each plumage colour per joint, so a bird arrives
// as 43–48 meshes spread over its 14 animated joints: one draw call (and one
// shadow draw) per colour. Parts under the same joint never move relative to
// each other, so each joint's parts become one mesh with their colours written
// into the vertices, under one white toon material per bird: 14 draws that put
// exactly the same triangles, normals and colours on screen. The merged meshes
// sit where the parts sat (same joint, identity transform, same vertex order),
// so the clips, the procedural rig and buildWingChain's tip search see the same
// geometry. Anything that is not a plain rigid part keeps its own material.
const mergeRigidBirdParts = (model: THREE.Object3D, createMaterial: CreateBirdPartMaterial) => {
  const parents = new Set<THREE.Object3D>();
  model.traverse((object) => {
    if (object instanceof THREE.Mesh && object.parent) parents.add(object.parent);
  });
  const sharedMaterials = new Map<string, THREE.Material>();
  const sourceGeometries = new Set<THREE.BufferGeometry>();
  const sourceMaterials = new Set<THREE.Material>();
  for (const parent of parents) {
    // Same side, texture and attribute layout can share one draw; anything that
    // differs in more than colour goes into a mesh of its own.
    const groups = new Map<string, { materialKey: string; parts: THREE.Mesh<THREE.BufferGeometry, BirdPartMaterial>[] }>();
    const ownMaterial = (part: THREE.Mesh) => {
      const materials: BirdPartMaterial[] = Array.isArray(part.material) ? part.material : [part.material];
      const toon = materials.map((material) => createMaterial(material, material.color ?? BIRD_FALLBACK_COLOR));
      part.material = Array.isArray(part.material) ? toon : toon[0];
    };
    for (const child of parent.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) sourceMaterials.add(material);
      if (!isRigidPart(child)) {
        ownMaterial(child);
        continue;
      }
      const materialKey = `${child.material.side}|${child.material.map?.uuid ?? ""}`;
      const key = `${materialKey}|${attributeLayout(child.geometry)}`;
      const group = groups.get(key);
      if (group) group.parts.push(child);
      else groups.set(key, { materialKey, parts: [child] });
    }
    let groupIndex = 0;
    for (const { materialKey, parts } of groups.values()) {
      const coloured = parts.map((part) => {
        const geometry = part.geometry.clone();
        const color = part.material.color ?? BIRD_FALLBACK_COLOR;
        const colors = new Float32Array(geometry.getAttribute("position").count * 3);
        for (let i = 0; i < colors.length; i += 3) {
          colors[i] = color.r;
          colors[i + 1] = color.g;
          colors[i + 2] = color.b;
        }
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        return geometry;
      });
      const geometry = mergeGeometries(coloured, false);
      for (const part of coloured) part.dispose();
      if (!geometry) {
        for (const part of parts) ownMaterial(part);
        continue;
      }
      let material = sharedMaterials.get(materialKey);
      if (!material) {
        material = createMaterial(parts[0].material, null);
        sharedMaterials.set(materialKey, material);
      }
      const merged = new THREE.Mesh(geometry, material);
      // Joint names are what the clips and the rig look up; this cannot match one.
      merged.name = `${parent.name}_plumage${groupIndex++ || ""}`;
      for (const part of parts) {
        sourceGeometries.add(part.geometry);
        part.removeFromParent();
      }
      parent.add(merged);
    }
  }
  for (const geometry of sourceGeometries) geometry.dispose();
  for (const material of sourceMaterials) material.dispose();
};

const disposeBirdModel = (model: THREE.Object3D) => {
  // Merged meshes share one material per bird, so release each material once.
  const materials = new Set<THREE.Material>();
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  // The tone ramp is shared by every bird, so it is not released here.
  for (const material of materials) material.dispose();
};

export {
  applyFlightPose, buildBirdRig, captureClipPose, disposeBirdModel, emptyRigJoints, findBirdJoint, mergeRigidBirdParts,
  restoreClipPose,
};
export type { BirdPartMaterial, BirdRigJoints, FlightPose, WingChain };
