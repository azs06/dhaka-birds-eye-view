import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
  const shoulder = model.getObjectByName(`WingJoint.${suffix}`);
  const forearm = model.getObjectByName(`ForearmJoint.${suffix}`);
  const hand = model.getObjectByName(`HandJoint.${suffix}`);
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

export { buildWingChain, disposeBirdModel, emptyRigJoints, mergeRigidBirdParts };
export type { BirdPartMaterial, BirdRigJoints, WingChain };
