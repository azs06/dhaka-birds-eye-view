import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { seededRandom } from "../../lib/math";
import type { BuildingCollider } from "../colliders";

/**
 * What every section of the fallback city shares. `random` is ONE seeded stream:
 * the sections must run in the order `addCity` calls them, on this instance.
 */
export function createCityContext(scene: THREE.Scene) {
  const random = seededRandom();
  const colliders: BuildingCollider[] = [];
  const fallbackWorld = new THREE.Group();
  fallbackWorld.name = "Procedural map fallback";
  scene.add(fallbackWorld);
  scene.userData.fallbackWorld = fallbackWorld;
  const proceduralBuildings = new THREE.Group();
  proceduralBuildings.name = "Procedural building fallback";
  fallbackWorld.add(proceduralBuildings);
  scene.userData.proceduralBuildings = proceduralBuildings;
  const sharedBox = new RoundedBoxGeometry(1, 1, 1, 2, 0.055);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  return { random, colliders, fallbackWorld, proceduralBuildings, sharedBox, unitBox, scene };
}

export type CityContext = ReturnType<typeof createCityContext>;
