import * as THREE from "three";
import { HORIZON_MASS_INNER_RADIUS } from "../world/night-windows";

type WorldRevealTransition = {
  progress: number;
  fallbackGroups: THREE.Group[];
  fallbackMaterials: THREE.Material[];
};

const collectFallbackMaterials = (groups: THREE.Group[]) => {
  const seen = new Set<THREE.Material>();
  for (const grp of groups) {
    grp.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat instanceof THREE.Material && mat.alphaHash) seen.add(mat);
      }
    });
  }
  return [...seen];
};

// The two disposal passes only ever touch the scene they were made for.
export function createFallbackWorldDisposal(scene: THREE.Scene) {
  const trimImmediateCanopy = () => {
    const immediateGroup = scene.userData.immediateCityMass as THREE.Group | undefined;
    const canopyMesh = immediateGroup?.userData.canopyMesh as THREE.InstancedMesh | undefined;
    if (immediateGroup && canopyMesh) {
      immediateGroup.remove(canopyMesh);
      canopyMesh.dispose();
      canopyMesh.geometry.dispose();
      if (canopyMesh.material instanceof THREE.Material) canopyMesh.material.dispose();
      delete immediateGroup.userData.canopyMesh;
    }
  };
  const disposeFallbackGroups = (groups: THREE.Group[]) => {
    HORIZON_MASS_INNER_RADIUS.value = 3_080;
    trimImmediateCanopy();
    const dropSet = new Set<THREE.Object3D>(groups);
    for (const grp of groups) {
      grp.visible = false;
      scene.remove(grp);
    }
    const liveGeoms = new Set<THREE.BufferGeometry>();
    const liveMats = new Set<THREE.Material>();
    scene.traverse((obj) => {
      if (dropSet.has(obj) || !(obj instanceof THREE.Mesh)) return;
      liveGeoms.add(obj.geometry);
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (mat instanceof THREE.Material) liveMats.add(mat);
      }
    });
    const disposedMats = new Set<THREE.Material>();
    for (const grp of groups) {
      grp.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        if (!liveGeoms.has(obj.geometry)) obj.geometry.dispose();
        for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          if (mat instanceof THREE.Material && !liveMats.has(mat)) {
            mat.dispose();
            disposedMats.add(mat);
          }
        }
      });
    }
    if (disposedMats.size > 0 && Array.isArray(scene.userData.nightGlowMaterials)) {
      scene.userData.nightGlowMaterials = (scene.userData.nightGlowMaterials as THREE.MeshStandardMaterial[])
        .filter((mat) => !disposedMats.has(mat));
    }
    if (groups.includes(scene.userData.fallbackWorld as THREE.Group)) {
      scene.userData.waterRibbons = [];
      scene.userData.fallbackFade = 0;
    }
  };
  return { trimImmediateCanopy, disposeFallbackGroups };
}

export { collectFallbackMaterials };
export type { WorldRevealTransition };
