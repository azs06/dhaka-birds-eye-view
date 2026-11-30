import * as THREE from "three";

/**
 * Marks an object the game keeps moving after it is built (a train, a cloud,
 * a perch halo, a rippling water ribbon), so `freezeStaticTransforms` leaves
 * it auto-updating. Its own static children can still be frozen: whenever a
 * moving parent recomposes, three re-derives its whole subtree anyway.
 */
export function markMovingTransform<T extends THREE.Object3D>(object: T) {
  object.userData.movingTransform = true;
  return object;
}

/**
 * Stop a finished, static subtree re-deriving its matrices every frame.
 *
 * three recomposes `matrix` for every object whose `matrixAutoUpdate` is on,
 * and an object that recomposes also forces a world-matrix multiply on its
 * entire subtree. A city of a few thousand objects that never move was paying
 * both, every frame. This brings every local and world matrix in the subtree
 * up to date once, then turns auto-update off on everything except Sprites
 * (the frame loop rescales labels) and objects marked with
 * `markMovingTransform`.
 *
 * Frozen objects are still visited every frame; `sealStaticSubtree` below
 * also stops that for subtrees with nothing moving inside.
 *
 * Anything that later moves a frozen object must call its `updateMatrix()`.
 * A frozen object added to a frozen parent later needs the same treatment
 * (call this on it before adding it), since `add()` does not touch matrices.
 */
export function freezeStaticTransforms(root: THREE.Object3D) {
  root.traverse((object) => {
    if (object instanceof THREE.Sprite || object.userData.movingTransform === true) return;
    object.updateMatrix();
    object.matrixAutoUpdate = false;
  });
  root.updateMatrixWorld(true);
  // Derive the subtree once more against wherever it ends up attached, on the
  // first frame it is drawn, in case its parent is not at the origin.
  root.matrixWorldNeedsUpdate = true;
}

function updateMatrixWorldWhileShown(this: THREE.Object3D, force?: boolean) {
  if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force);
  // A forced pass skipped while hidden is owed on the first frame shown.
  else if (force === true) this.matrixWorldNeedsUpdate = true;
}

/**
 * Skip a moving object's matrix work, and its subtree's, while it is hidden.
 * The frame loop hides most perch halos and, in some weather and views, the
 * clouds; hidden, they draw nothing, yet the renderer still walked into each
 * one every frame. Shown again, a moving object recomposes its matrix and so
 * re-derives its whole subtree that same frame.
 *
 * Only for objects nothing reads `matrixWorld` from while they are hidden
 * (the frame loop reads their `position`).
 */
export function skipMatrixWhileHidden<T extends THREE.Object3D>(object: T) {
  object.updateMatrixWorld = updateMatrixWorldWhileShown;
  return object;
}

// Shared by every sealed root, so sealing allocates nothing per object.
function updateSealedMatrixWorld(this: THREE.Object3D, force?: boolean) {
  if (force === true || this.matrixWorldNeedsUpdate) THREE.Object3D.prototype.updateMatrixWorld.call(this, true);
}

/**
 * Freeze a static subtree and stop the renderer walking into it every frame.
 *
 * Frozen objects still cost a visit each: three r185's
 * `Object3D.updateMatrixWorld` recurses into every child unconditionally
 * (`matrixWorldAutoUpdate` only skips an object's own multiply, not its
 * children), so a frozen city of thousands of objects was still walked in
 * full by the renderer's `scene.updateMatrixWorld()` each frame. A sealed
 * root re-derives its subtree only when forced from above (an ancestor's
 * matrix changed) or when its own `matrixWorldNeedsUpdate` is set, which
 * `freezeStaticTransforms` does once so the first frame places the subtree
 * against its real parent.
 *
 * Refuses (returns false, leaving the subtree merely frozen) when the subtree
 * holds anything the frame loop moves: Sprites and `markMovingTransform`
 * objects would never be re-derived inside a sealed root.
 *
 * After sealing, anything added under the root or moved inside it later must
 * bring its own world matrix up to date (`updateMatrixWorld(true)` on the
 * newcomer, or set `matrixWorldNeedsUpdate` on the sealed root).
 */
export function sealStaticSubtree(root: THREE.Object3D) {
  let moving = false;
  root.traverse((object) => {
    if (object instanceof THREE.Sprite || object.userData.movingTransform === true) moving = true;
  });
  freezeStaticTransforms(root);
  if (moving) return false;
  root.updateMatrixWorld = updateSealedMatrixWorld;
  return true;
}
