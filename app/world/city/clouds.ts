import * as THREE from "three";
import { CLOUD_BASE_ALTITUDE, CLOUD_FIELD_RADIUS, CLOUD_LAYER_DEPTH } from "../../flight/constants";
import { freezeStaticTransforms, markMovingTransform, skipMatrixWhileHidden } from "../freeze-transforms";
import type { CityContext } from "./context";

export function addClouds(city: CityContext) {
  const { scene, random } = city;
  // Clouds float in a band the bird can climb through and fly above (see
  // CLOUD_BASE_ALTITUDE). The perspective cameras give them parallax from any
  // side. The isometric camera has none, so there the flattened puffs read as
  // white patches painted on the ground and the frame loop hides them.
  const clouds: THREE.Group[] = [];
  const puffGeometry = new THREE.SphereGeometry(1, 18, 12);
  for (let i = 0; i < 14; i++) {
    const cloud = new THREE.Group();
    // One material per cloud so each can fade out on its own near the field edge.
    const cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xe9e5d5, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false });
    cloud.userData.weatherOpacity = cloudMaterial.opacity;
    for (let puff = 0; puff < 5; puff++) {
      const sphere = new THREE.Mesh(puffGeometry, cloudMaterial);
      sphere.position.set((puff - 2) * 36 + random() * 16, random() * 14, random() * 20);
      sphere.scale.set(38 + random() * 24, 14 + random() * 10, 22 + random() * 16);
      cloud.add(sphere);
    }
    cloud.position.set(
      (random() * 2 - 1) * CLOUD_FIELD_RADIUS,
      CLOUD_BASE_ALTITUDE + random() * CLOUD_LAYER_DEPTH,
      (random() * 2 - 1) * CLOUD_FIELD_RADIUS,
    );
    cloud.userData.speed = 1.2 + random() * 1.8;
    // The frame loop drifts and wraps each cloud and the weather rescales it;
    // the puffs only ever ride along. Hidden (isometric view, weather, faded
    // out) a cloud draws nothing, so its matrices wait until it is shown,
    // when it recomposes from wherever it has drifted to.
    freezeStaticTransforms(skipMatrixWhileHidden(markMovingTransform(cloud)));
    scene.add(cloud);
    clouds.push(cloud);
  }
  scene.userData.clouds = clouds;
}
