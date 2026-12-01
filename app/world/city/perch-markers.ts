import * as THREE from "three";
import type { Perch } from "../colliders";
import { freezeStaticTransforms, markMovingTransform, skipMatrixWhileHidden } from "../freeze-transforms";
import type { CityContext } from "./context";

export function addPerchMarkers(city: CityContext, perches: Perch[]) {
  const { scene } = city;
  const perchMarkers: THREE.Group[] = [];
  for (const [index, perch] of perches.entries()) {
    const marker = new THREE.Group();
    marker.position.copy(perch.position).add(new THREE.Vector3(0, 3.2, 0));
    marker.userData.baseY = marker.position.y;
    marker.userData.phase = index * 0.9;
    marker.renderOrder = 20;
    marker.visible = false;
    const markerMaterial = new THREE.MeshBasicMaterial({
      color: 0xf6ead0,
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.09, 10, 40), markerMaterial);
    ring.rotation.x = Math.PI / 2;
    marker.add(ring);
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.4, 0.05, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xcfe8e0,
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.22;
    marker.add(innerRing);
    const shimmer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.28, 4.2, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xf6ead0, transparent: true, opacity: 0, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }),
    );
    shimmer.position.y = 2.2;
    marker.add(shimmer);
    // The frame loop bobs, scales and turns a halo while the bird is near it;
    // the three rings and the shimmer inside it never move on their own. It
    // hides every halo beyond a few hundred metres, which is most of them.
    freezeStaticTransforms(skipMatrixWhileHidden(markMovingTransform(marker)));
    scene.add(marker);
    perchMarkers.push(marker);
    perch.marker = marker;
  }
  scene.userData.perches = perches;
  scene.userData.perchMarkers = perchMarkers;
}
