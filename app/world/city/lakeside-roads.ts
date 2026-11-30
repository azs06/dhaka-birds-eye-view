import * as THREE from "three";
import { createTrafficSimulation } from "../traffic";
import type { CityContext } from "./context";

export function addLakesideRoads(city: CityContext) {
  const { scene, fallbackWorld } = city;
  const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x6b6b6a, roughness: 0.97, alphaHash: true });
  const lineMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9c277,
    roughness: 0.9,
    emissive: 0x8b641e,
    emissiveIntensity: 0,
    alphaHash: true,
  });
  lineMaterial.userData.nightGlowIntensity = 0.32;
  const nightGlowMaterials = scene.userData.nightGlowMaterials as THREE.MeshStandardMaterial[] | undefined ?? [];
  if (!scene.userData.nightGlowMaterials) scene.userData.nightGlowMaterials = nightGlowMaterials;
  nightGlowMaterials.push(lineMaterial);
  const concreteMaterial = new THREE.MeshStandardMaterial({ color: 0xb9af99, roughness: 0.96, alphaHash: true });
  const curbGeometry = new THREE.BoxGeometry(2200, 1.4, 3.2);
  for (const z of [-285, 285]) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(2200, 1.1, 38), roadMaterial);
    road.position.set(0, 0.55, z);
    road.receiveShadow = true;
    fallbackWorld.add(road);
    for (let x = -1050; x < 1050; x += 55) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(26, 0.15, 1.5), lineMaterial);
      line.position.set(x, 1.15, z);
      fallbackWorld.add(line);
    }
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeometry, concreteMaterial);
      curb.position.set(0, 1.05, z + side * 21);
      curb.receiveShadow = true;
      fallbackWorld.add(curb);
    }
  }

  scene.userData.trafficSimulation = createTrafficSimulation(fallbackWorld, [
    { id: -1, points: [[-1_100, -281], [1_100, -281]], kind: "primary", name: "Hatirjheel north road" },
    { id: -2, points: [[1_100, 281], [-1_100, 281]], kind: "primary", name: "Hatirjheel south road" },
  ], 24);

  const lampMetal = new THREE.MeshStandardMaterial({ color: 0x454f4e, roughness: 0.64, metalness: 0.5, alphaHash: true });
  const lampGlow = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    roughness: 0.35,
    emissive: 0xffb45e,
    emissiveIntensity: 0,
    alphaHash: true,
  });
  lampGlow.userData.nightGlowIntensity = 0.78;
  nightGlowMaterials.push(lampGlow);
  const lampPostTransforms: THREE.Matrix4[] = [];
  const lampBulbTransforms: THREE.Matrix4[] = [];
  const lampUnitQuat = new THREE.Quaternion();
  const lampUnitScale = new THREE.Vector3(1, 1, 1);
  for (const z of [-309, 309]) {
    for (let x = -1000; x <= 1000; x += 95) {
      lampPostTransforms.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 6, z), lampUnitQuat, lampUnitScale));
      lampBulbTransforms.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 11.2, z), lampUnitQuat, lampUnitScale));
    }
  }
  const lampPostMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.48, 10, 7), lampMetal, lampPostTransforms.length);
  const lampBulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.66, 8, 5), lampGlow, lampBulbTransforms.length);
  lampPostTransforms.forEach((m, i) => lampPostMesh.setMatrixAt(i, m));
  lampBulbTransforms.forEach((m, i) => lampBulbMesh.setMatrixAt(i, m));
  lampPostMesh.instanceMatrix.needsUpdate = true;
  lampBulbMesh.instanceMatrix.needsUpdate = true;
  fallbackWorld.add(lampPostMesh, lampBulbMesh);

  for (const x of [-590, -70, 510]) {
    const bridgeCenter = Math.sin(x * 0.0042) * 90;
    const bridge = new THREE.Group();
    bridge.position.set(x, 0, bridgeCenter);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(42, 5, 440), roadMaterial);
    deck.position.y = 6;
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridge.add(deck);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3, 5, 440), lineMaterial);
      rail.position.set(side * 19, 10, 0);
      bridge.add(rail);
    }
    for (const offset of [-150, 0, 150]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 7.5, 16, 8), concreteMaterial);
      pier.position.set(0, 0.5, offset);
      pier.castShadow = true;
      bridge.add(pier);
    }
    fallbackWorld.add(bridge);
  }
  return { lampBulbTransforms };
}
