import * as THREE from "three";
import type { Perch } from "../colliders";
import { addPersistentDhakaLandmarks } from "../dhaka-landmarks";
import { addClouds } from "./clouds";
import { createCityContext } from "./context";
import { addFallbackBuildings } from "./fallback-buildings";
import { addFallbackTrees } from "./fallback-trees";
import { addGround } from "./ground";
import { addHatirjheelLake } from "./lake";
import { addLakesideRoads } from "./lakeside-roads";
import { addParks } from "./parks";
import { addPerchMarkers } from "./perch-markers";
import { addPlaceLabels } from "./place-labels";

export function addCity(scene: THREE.Scene) {
  const city = createCityContext(scene);
  const { colliders } = city;
  addGround(city);
  addParks(city);
  addHatirjheelLake(city);
  const { lampBulbTransforms } = addLakesideRoads(city);
  addFallbackBuildings(city);
  addFallbackTrees(city, lampBulbTransforms);

  const landmarkWorld = addPersistentDhakaLandmarks(scene);
  colliders.push(...landmarkWorld.colliders);

  const perches: Perch[] = [...landmarkWorld.perches];

  addPlaceLabels(city);
  addPerchMarkers(city, perches);
  addClouds(city);
  return colliders;
}
