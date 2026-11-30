import * as THREE from "three";
import { clamp } from "../../lib/math";
import { coordinatesToWorld } from "../geo";
import { DHAKA_LANDMARKS } from "../landmark-data";
import { applyNightWindows } from "../night-windows";
import type { CityContext } from "./context";

export function addFallbackBuildings(city: CityContext) {
  const { random, colliders, proceduralBuildings, sharedBox, unitBox } = city;
  const buildingColors = [0xd2ccc1, 0xc4beb4, 0x8a5a4a, 0xcbbfa8, 0xd9d3c8, 0x9a958c];
  const buildingMaterials = buildingColors.map((color) => applyNightWindows(new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.01, alphaHash: true }), 0.48, true));
  const plinthMaterial = new THREE.MeshStandardMaterial({ color: 0x9c968c, roughness: 0.93, alphaHash: true });
  const rooftopMaterial = new THREE.MeshStandardMaterial({ color: 0x7c7770, roughness: 0.94, alphaHash: true });
  const bodyBuckets: THREE.Matrix4[][] = buildingColors.map(() => []);
  const plinthTransforms: THREE.Matrix4[] = [];
  const parapetTransforms: THREE.Matrix4[] = [];
  const fbPos = new THREE.Vector3();
  const fbScale = new THREE.Vector3();
  const fbQuat = new THREE.Quaternion();
  const fbAxisY = new THREE.Vector3(0, 1, 0);
  const landmarkClearings = DHAKA_LANDMARKS.map((landmark) => coordinatesToWorld(landmark.lat, landmark.lon));

  for (let gx = -1040; gx <= 1040; gx += 92) {
    for (let gz = -980; gz <= 980; gz += 92) {
      const lakeCenter = Math.sin(gx * 0.0042) * 90 + Math.sin(gx * 0.009) * 24;
      if (
        Math.abs(gz - lakeCenter) < 195 ||
        Math.abs(Math.abs(gz) - 285) < 42 ||
        Math.abs(gx - 180) < 165 ||
        landmarkClearings.some((landmark) => Math.hypot(gx - landmark.x, gz - landmark.y) < 125) ||
        random() < 0.16
      ) continue;
      const width = 22 + random() * 20;
      const depth = 20 + random() * 20;
      const central = 1 - clamp(Math.hypot(gx * 0.55, gz * 0.55) / 950, 0, 1);
      const height = 14 + random() * 34 + central * random() * 48;
      const colorIndex = Math.floor(random() * buildingMaterials.length);
      const bx = gx + (random() - 0.5) * 22;
      const bz = gz + (random() - 0.5) * 22;
      fbQuat.setFromAxisAngle(fbAxisY, (random() - 0.5) * 0.12);
      bodyBuckets[colorIndex].push(
        new THREE.Matrix4().compose(fbPos.set(bx, height / 2, bz), fbQuat, fbScale.set(width, height, depth)),
      );
      plinthTransforms.push(
        new THREE.Matrix4().compose(fbPos.set(bx, 2.15, bz), fbQuat, fbScale.set(width * 1.015, 4.2, depth * 1.015)),
      );
      parapetTransforms.push(
        new THREE.Matrix4().compose(fbPos.set(bx, height + 0.7, bz), fbQuat, fbScale.set(width * 0.88, 1.6, depth * 0.88)),
      );
      colliders.push({
        x: bx,
        z: bz,
        halfWidth: width * 0.58,
        halfDepth: depth * 0.58,
        top: height,
      });
    }
  }

  bodyBuckets.forEach((transforms, bucket) => {
    if (transforms.length === 0) return;
    const mesh = new THREE.InstancedMesh(sharedBox, buildingMaterials[bucket], transforms.length);
    transforms.forEach((m, index) => mesh.setMatrixAt(index, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    proceduralBuildings.add(mesh);
  });
  if (plinthTransforms.length > 0) {
    const plinthMesh = new THREE.InstancedMesh(unitBox, plinthMaterial, plinthTransforms.length);
    plinthTransforms.forEach((m, index) => plinthMesh.setMatrixAt(index, m));
    plinthMesh.instanceMatrix.needsUpdate = true;
    proceduralBuildings.add(plinthMesh);
  }
  if (parapetTransforms.length > 0) {
    const parapetMesh = new THREE.InstancedMesh(sharedBox, rooftopMaterial, parapetTransforms.length);
    parapetTransforms.forEach((m, index) => parapetMesh.setMatrixAt(index, m));
    parapetMesh.instanceMatrix.needsUpdate = true;
    proceduralBuildings.add(parapetMesh);
  }
}
