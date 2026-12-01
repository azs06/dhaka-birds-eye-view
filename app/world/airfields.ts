import { TEJGAON_AIRPORT } from "./ground-infrastructure";
import { pointInPolygon } from "../lib/math";
import { coordinatesToWorld } from "./geo";
import type { MapPoint } from "./types";

// The procedural airport runway (3.2 km) and terminal apron extend far past the
// small landmark anchor box, so OSM roads/buildings and procedural tiles all
// test against its rotated footprint to keep the tarmac clear of z-fighting.
// Each airfield's frame is its landmark's own detail group: origin at the table
// lat/lon, turned by its heading, local +Z down the runway. Rectangles are in
// that frame.
const AIRFIELD_CLEARANCES = [
  {
    // Hazrat Shahjalal: heading 0.628 (runway 14/32 at bearing 144°), local +Z
    // down the runway to the SE and local +X toward the terminals (NE).
    lat: 23.845004,
    lon: 90.396455,
    heading: 0.628,
    rects: [
      // The airfield: runway, both parallel taxiways, the west aprons, the main
      // apron and the Terminal 1/2 hall.
      { minX: -490, maxX: 1_000, minZ: -1_480, maxZ: 1_930 },
      // Terminal 3 and its landside canopy.
      { minX: 990, maxX: 1_330, minZ: 670, maxZ: 1_450 },
      // The Terminal 1/2 forecourt and car parks, up to Airport Road.
      { minX: 979, maxX: 1_300, minZ: -100, maxZ: 680 },
    ],
  },
  {
    // Tejgaon: local +Z down runway 17/35 to the SSE, local +X east to the
    // aprons. The rectangles tile the inside of the aerodrome fence (OSM way
    // 622567201) and stop short of everything round it: the Air Force Museum
    // strip and its lawns (west of x -62 for z < 240), Agargaon Link Road,
    // which hugs the fence down the west side and round the south tip, the
    // street along the east aprons, and the pond beside the north-east grass.
    // They are what roads are clipped against. The mown grass fills the whole
    // fence polygon, which the rectangles cannot tile exactly, so buildings
    // and trees are also kept out of `fence` itself (see inAirportClearance).
    lat: TEJGAON_AIRPORT.centre[0],
    lon: TEJGAON_AIRPORT.centre[1],
    heading: TEJGAON_AIRPORT.heading,
    fence: TEJGAON_AIRPORT.boundary,
    rects: [
      // Runway strip and its shoulders, end to end.
      { minX: -50, maxX: 75, minZ: -1_400, maxZ: 1_380 },
      // The grass east of the runway's north half.
      { minX: 75, maxX: 195, minZ: -1_310, maxZ: -480 },
      { minX: 75, maxX: 150, minZ: -480, maxZ: -290 },
      // The taxiway's north leg, stepped under the fence line it follows.
      { minX: 150, maxX: 260, minZ: -362, maxZ: -290 },
      { minX: 260, maxX: 432, minZ: -335, maxZ: -290 },
      // Taxiway loop, the three east aprons and the big hangars.
      { minX: 75, maxX: 432, minZ: -290, maxZ: 960 },
      { minX: 432, maxX: 455, minZ: -235, maxZ: -60 },
      { minX: 432, maxX: 470, minZ: -60, maxZ: 80 },
      { minX: 432, maxX: 490, minZ: 80, maxZ: 830 },
      { minX: 490, maxX: 515, minZ: 400, maxZ: 440 },
      { minX: 490, maxX: 545, minZ: 440, maxZ: 760 },
      // South-east grass down to the Bijoy Sarani end.
      { minX: 75, maxX: 205, minZ: 960, maxZ: 1_380 },
      // West hangars and the parade-ground lawns south of them.
      { minX: -170, maxX: -50, minZ: 250, maxZ: 370 },
      { minX: -205, maxX: -50, minZ: 370, maxZ: 1_340 },
      // The south tip, inside the bend of Agargaon Link Road.
      { minX: -120, maxX: 75, minZ: 1_380, maxZ: 1_430 },
      { minX: -40, maxX: 75, minZ: 1_430, maxZ: 1_480 },
      { minX: 75, maxX: 190, minZ: 1_380, maxZ: 1_460 },
    ],
  },
].map((field) => {
  const world = coordinatesToWorld(field.lat, field.lon);
  const reach = Math.max(...field.rects.map((rect) => Math.hypot(
    Math.max(Math.abs(rect.minX), Math.abs(rect.maxX)),
    Math.max(Math.abs(rect.minZ), Math.abs(rect.maxZ)),
  )));
  // The fence in world metres, with its bounding box for a quick reject.
  const fence = (field.fence ?? []).map(([lat, lon]): MapPoint => {
    const point = coordinatesToWorld(lat, lon);
    return [point.x, point.y];
  });
  const fenceBox = {
    minX: Math.min(...fence.map(([x]) => x)),
    maxX: Math.max(...fence.map(([x]) => x)),
    minZ: Math.min(...fence.map(([, z]) => z)),
    maxZ: Math.max(...fence.map(([, z]) => z)),
  };
  return { x: world.x, z: world.y, cos: Math.cos(field.heading), sin: Math.sin(field.heading), rects: field.rects, reach, fence, fenceBox };
});
// Callers pad the rectangles by 20 to 40 m; the fence is only padded this far,
// so the streets and plots that hug its outside keep their buildings and trees.
const AIRFIELD_FENCE_PAD = 6;
type AirfieldClearance = (typeof AIRFIELD_CLEARANCES)[number];

function toAirfieldLocal(field: AirfieldClearance, x: number, z: number): [number, number] {
  const dx = x - field.x;
  const dz = z - field.z;
  return [dx * field.cos - dz * field.sin, dx * field.sin + dz * field.cos];
}

export function inAirportClearance(x: number, z: number, pad = 0) {
  for (const field of AIRFIELD_CLEARANCES) {
    const reach = field.reach + pad;
    if (Math.abs(x - field.x) > reach || Math.abs(z - field.z) > reach) continue;
    const [localX, localZ] = toAirfieldLocal(field, x, z);
    for (const rect of field.rects) {
      if (localX > rect.minX - pad && localX < rect.maxX + pad && localZ > rect.minZ - pad && localZ < rect.maxZ + pad) {
        return true;
      }
    }
  }
  // Inside an aerodrome fence, or within a few metres of it.
  for (const { fence, fenceBox } of AIRFIELD_CLEARANCES) {
    if (fence.length < 3) continue;
    const reach = Math.min(Math.max(pad, 0), AIRFIELD_FENCE_PAD);
    if (x < fenceBox.minX - reach || x > fenceBox.maxX + reach || z < fenceBox.minZ - reach || z > fenceBox.maxZ + reach) continue;
    if (pointInPolygon(x, z, fence)) return true;
    if (reach > 0 && (
      pointInPolygon(x - reach, z, fence) || pointInPolygon(x + reach, z, fence)
      || pointInPolygon(x, z - reach, fence) || pointInPolygon(x, z + reach, fence)
    )) return true;
  }
  return false;
}

/** Clip a world-space segment against every airfield's rotated runway and apron rectangles. */
export function clipSegmentOutsideAirport(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  pad = 0,
): Array<[number, number, number, number]> {
  let surviving: Array<[number, number]> = [[0, 1]];

  for (const field of AIRFIELD_CLEARANCES) {
    const reach = field.reach + pad;
    if (Math.min(x1, x2) - field.x > reach || field.x - Math.max(x1, x2) > reach) continue;
    if (Math.min(z1, z2) - field.z > reach || field.z - Math.max(z1, z2) > reach) continue;
    const [lx1, lz1] = toAirfieldLocal(field, x1, z1);
    const [lx2, lz2] = toAirfieldLocal(field, x2, z2);
    const dlx = lx2 - lx1;
    const dlz = lz2 - lz1;
    for (const rect of field.rects) {
      const minX = rect.minX - pad;
      const maxX = rect.maxX + pad;
      const minZ = rect.minZ - pad;
      const maxZ = rect.maxZ + pad;
      let tEnter = 0;
      let tExit = 1;
      let intersects = true;

      if (Math.abs(dlx) < 1e-9) {
        if (lx1 <= minX || lx1 >= maxX) intersects = false;
      } else {
        let tx0 = (minX - lx1) / dlx;
        let tx1 = (maxX - lx1) / dlx;
        if (tx0 > tx1) [tx0, tx1] = [tx1, tx0];
        tEnter = Math.max(tEnter, tx0);
        tExit = Math.min(tExit, tx1);
      }

      if (intersects) {
        if (Math.abs(dlz) < 1e-9) {
          if (lz1 <= minZ || lz1 >= maxZ) intersects = false;
        } else {
          let tz0 = (minZ - lz1) / dlz;
          let tz1 = (maxZ - lz1) / dlz;
          if (tz0 > tz1) [tz0, tz1] = [tz1, tz0];
          tEnter = Math.max(tEnter, tz0);
          tExit = Math.min(tExit, tz1);
        }
      }

      if (!intersects || tEnter >= tExit) continue;
      const next: Array<[number, number]> = [];
      for (const [start, end] of surviving) {
        if (tExit <= start || tEnter >= end) {
          next.push([start, end]);
          continue;
        }
        if (tEnter > start + 1e-4) next.push([start, tEnter]);
        if (tExit < end - 1e-4) next.push([tExit, end]);
      }
      surviving = next;
      if (surviving.length === 0) return [];
    }
  }

  return surviving.map(([a, b]) => [
    x1 + (x2 - x1) * a,
    z1 + (z2 - z1) * a,
    x1 + (x2 - x1) * b,
    z1 + (z2 - z1) * b,
  ]);
}
