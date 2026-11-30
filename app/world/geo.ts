import * as THREE from "three";

const MAP_CENTER = { lat: 23.7715, lon: 90.4165 };
// Half-extents (metres) of the flyable world, matched to the OSM fetch BOUNDS
// in app/api/osm/route.ts: ~+/-12 km E-W and reaching Uttara in the north.
// x reaches about 220 m past the east bound (12 077 m) so the whole Bangladesh–China
// Friendship Exhibition Center, whose hall ends at 12 212 m, can be flown
// round before the soft turn-back starts.
export const FLIGHT_EXTENT = { x: 12_300, z: 14_800 };

export function coordinatesToWorld(lat: number, lon: number) {
  const metresPerLongitude = 111_320 * Math.cos(MAP_CENTER.lat * Math.PI / 180);
  return new THREE.Vector2(
    (lon - MAP_CENTER.lon) * metresPerLongitude,
    -(lat - MAP_CENTER.lat) * 110_540,
  );
}

/** Inverse of coordinatesToWorld, for turning a spot in the sky back into a link. */
export function worldToCoordinates(x: number, z: number) {
  const metresPerLongitude = 111_320 * Math.cos(MAP_CENTER.lat * Math.PI / 180);
  return {
    lat: MAP_CENTER.lat - z / 110_540,
    lon: MAP_CENTER.lon + x / metresPerLongitude,
  };
}
