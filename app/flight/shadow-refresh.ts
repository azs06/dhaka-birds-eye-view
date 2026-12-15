import { Vector3 } from "three";

// The directional light orbits the origin at a fixed radius. Compare the
// chord with the last rendered direction so small steps accumulate correctly.
const maxDriftSquared = 4 * Math.sin(1.25 * Math.PI / 360) ** 2;

export function createShadowRefresh(interval: number) {
  const cachedLight = new Vector3();
  let frames = 0;
  let passes = 0;
  return {
    get passes() { return passes; },
    due(light: Vector3, moving: boolean, capture: boolean) {
      frames++;
      const drift = cachedLight.distanceToSquared(light);
      // Paused views have no periodic refresh. Never leave a clock adjustment
      // stale there, or capture an old shadow in a postcard.
      if (!moving || capture) return drift > 0;
      return frames >= interval || drift > light.lengthSq() * maxDriftSquared;
    },
    // Include explicit invalidations (tile changes, jumps, resize) so they
    // replace the next periodic pass instead of causing two adjacent passes.
    rendered(light: Vector3) {
      cachedLight.copy(light);
      frames = 0;
      passes++;
    },
  };
}
