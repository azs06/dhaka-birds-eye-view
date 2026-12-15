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

export async function addCity(scene: THREE.Scene, checkpoint: () => Promise<void>) {
  const city = createCityContext(scene);
  const { colliders } = city;
  addGround(city);
  await checkpoint();
  addParks(city);
  await checkpoint();
  addHatirjheelLake(city);
  const { lampBulbTransforms } = addLakesideRoads(city);
  await checkpoint();
  addFallbackBuildings(city);
  await checkpoint();
  addFallbackTrees(city, lampBulbTransforms);

  await checkpoint();
  const landmarkWorld = await addPersistentDhakaLandmarks(scene, checkpoint);
  colliders.push(...landmarkWorld.colliders);

  const perches: Perch[] = [...landmarkWorld.perches];

  await checkpoint();
  addPlaceLabels(city);
  addPerchMarkers(city, perches);
  await checkpoint();
  addClouds(city);
  return colliders;
}
