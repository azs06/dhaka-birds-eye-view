import type { MapPoint } from "./types";

/**
 * The drawn 8 m canals as straight runs, for kingfishers (an 8 m ribbon is too thin for the point
 * probes that find lakes). Run r is x1, z1, x2, z2 at seg[4r .. 4r + 3], each at least 1 m long,
 * in polyline order. Runs are grouped into chains, each a stretch a bird can follow end to end:
 * chain c is runs chainStart[c] .. chainStart[c + 1] - 1, and chainOf[r] is the chain of run r.
 */
export type CanalRuns = {
  seg: Float64Array;
  chainOf: Int32Array;
  chainStart: Int32Array;
};

/**
 * Drawn width of a non-area OSM waterway (0 = not drawn). The bundled map
 * carries no waterway tags, so total length stands in for them: Old Dhaka's
 * web of short, mostly covered drains is skipped, streams and khals draw
 * narrow, and only long lines (canals, unmapped river channels) keep 8 m.
 */
export function waterLineWidth(points: MapPoint[]) {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  }
  if (length < 400) return 0;
  return length < 1_500 ? 3 : 8;
}

/**
 * Keep only the segments of a linear waterway that run outside mapped water
 * polygons so OSM river centrelines (e.g. down the Buriganga or Turag) do not
 * draw across the river surface. Bank-crossing ends tuck slightly inside the
 * polygon so canals meet shorelines cleanly beneath the water-area layer.
 */
export function clipWaterwayOutsideAreas(
  points: MapPoint[],
  ribbonWidth: number,
  inWaterArea: (x: number, z: number) => boolean,
): Array<[number, number, number, number]> {
  const runs: Array<[number, number, number, number]> = [];
  if (points.length < 2) return runs;
  let prevCovered = inWaterArea(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index++) {
    const [x1, z1] = points[index - 1];
    const [x2, z2] = points[index];
    const nextCovered = inWaterArea(x2, z2);
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 1) {
      prevCovered = nextCovered;
      continue;
    }
    if (length <= 40 && prevCovered === nextCovered) {
      if (!prevCovered) runs.push([x1, z1, x2, z2]);
      prevCovered = nextCovered;
      continue;
    }
    const steps = Math.max(1, Math.ceil(length / 40));
    const covered = new Uint8Array(steps + 1);
    covered[0] = prevCovered ? 1 : 0;
    covered[steps] = nextCovered ? 1 : 0;
    let coveredCount = covered[0] + covered[steps];
    for (let step = 1; step < steps; step++) {
      const t = step / steps;
      if (inWaterArea(x1 + dx * t, z1 + dz * t)) {
        covered[step] = 1;
        coveredCount++;
      }
    }
    prevCovered = nextCovered;
    if (coveredCount === 0) {
      runs.push([x1, z1, x2, z2]);
      continue;
    }
    if (coveredCount === steps + 1) continue;
    const refine = (lo: number, hi: number, loCovered: boolean) => {
      for (let iter = 0; iter < 5; iter++) {
        const mid = (lo + hi) * 0.5;
        if (inWaterArea(x1 + dx * mid, z1 + dz * mid) === loCovered) lo = mid;
        else hi = mid;
      }
      return (lo + hi) * 0.5;
    };
    const tuck = Math.min(ribbonWidth, 8) / length;
    let start = 0;
    while (start <= steps) {
      if (covered[start]) {
        start++;
        continue;
      }
      let end = start;
      while (end < steps && !covered[end + 1]) end++;
      const t0 = start === 0 ? 0 : Math.max(0, refine((start - 1) / steps, start / steps, true) - tuck);
      const t1 = end === steps ? 1 : Math.min(1, refine(end / steps, (end + 1) / steps, false) + tuck);
      if ((t1 - t0) * length >= 1) {
        runs.push([x1 + dx * t0, z1 + dz * t0, x1 + dx * t1, z1 + dz * t1]);
      }
      start = end + 1;
    }
  }
  return runs;
}
