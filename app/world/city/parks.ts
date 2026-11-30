import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sealStaticSubtree } from "../freeze-transforms";
import { DHAKA_OPEN_GROUNDS, DHAKA_PARKS } from "../green-space";
import type { CityContext } from "./context";

export function addParks(city: CityContext) {
  const { scene } = city;
  // Explicit Dhaka park lawns merged into two static draw calls (turf + paths)
  // so green space appears cleanly where real Dhaka parks sit.
  const parksGroup = new THREE.Group();
  parksGroup.name = "Dhaka urban parks";
  const parkTurfMaterial = new THREE.MeshStandardMaterial({
    color: 0x576d44,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: 3,
    polygonOffsetUnits: 3,
  });
  const parkPathMaterial = new THREE.MeshStandardMaterial({
    color: 0xb7aa96,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const turfGeometries: THREE.BufferGeometry[] = [];
  const understoryGeometries: THREE.BufferGeometry[] = [];
  const pathGeometries: THREE.BufferGeometry[] = [];
  // Open campus grounds read as one sweep of lawn under their park rows.
  for (const ground of DHAKA_OPEN_GROUNDS) {
    const groundGeo = new THREE.PlaneGeometry(ground.maxX - ground.minX, ground.maxZ - ground.minZ);
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.translate((ground.minX + ground.maxX) / 2, 0.19, (ground.minZ + ground.maxZ) / 2);
    turfGeometries.push(groundGeo);
  }
  DHAKA_PARKS.forEach((park, index) => {
    const lawnGeo = new THREE.CircleGeometry(1, 28);
    lawnGeo.scale(park.rx, park.rz, 1);
    lawnGeo.rotateZ(-park.angle);
    lawnGeo.rotateX(-Math.PI / 2);
    lawnGeo.translate(park.x, 0.22 + (index % 5) * 0.006, park.z);
    (park.understory ? understoryGeometries : turfGeometries).push(lawnGeo);
    if (park.hasLoop) {
      const loopGeo = new THREE.RingGeometry(0.66, 0.71, 28);
      loopGeo.scale(park.rx, park.rz, 1);
      loopGeo.rotateZ(-park.angle);
      loopGeo.rotateX(-Math.PI / 2);
      loopGeo.translate(park.x, 0.28 + (index % 3) * 0.004, park.z);
      pathGeometries.push(loopGeo);
    }
  });
  const mergedTurf = mergeGeometries(turfGeometries, false);
  turfGeometries.forEach((geometry) => geometry.dispose());
  if (mergedTurf) {
    const turfMesh = new THREE.Mesh(mergedTurf, parkTurfMaterial);
    turfMesh.name = "Dhaka park turf";
    turfMesh.receiveShadow = true;
    turfMesh.matrixAutoUpdate = false;
    parksGroup.add(turfMesh);
  }
  const mergedUnderstory = understoryGeometries.length > 0 ? mergeGeometries(understoryGeometries, false) : null;
  understoryGeometries.forEach((geometry) => geometry.dispose());
  if (mergedUnderstory) {
    const understoryMaterial = parkTurfMaterial.clone();
    understoryMaterial.color.setHex(0x34492f);
    const understoryMesh = new THREE.Mesh(mergedUnderstory, understoryMaterial);
    understoryMesh.name = "Dhaka woodland understory";
    understoryMesh.receiveShadow = true;
    understoryMesh.matrixAutoUpdate = false;
    parksGroup.add(understoryMesh);
  }
  const mergedPaths = pathGeometries.length > 0 ? mergeGeometries(pathGeometries, false) : null;
  pathGeometries.forEach((geometry) => geometry.dispose());
  if (mergedPaths) {
    const pathMesh = new THREE.Mesh(mergedPaths, parkPathMaterial);
    pathMesh.name = "Dhaka park paths";
    pathMesh.receiveShadow = true;
    pathMesh.matrixAutoUpdate = false;
    parksGroup.add(pathMesh);
  }
  sealStaticSubtree(parksGroup);
  scene.add(parksGroup);
}
