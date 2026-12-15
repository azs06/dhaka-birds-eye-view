export type BoatRoute = [x: number, z: number, yaw: number, radius: number];

// Centre, heading and turning radius. The long axis follows the channel
// between crossings, with room for the bow and wake on both turns.
export const routes: BoatRoute[] = [
  [-805, 1220, -.48, 15], [-634, 965, -.48, 35], [-470, 512, -.45, 38],
  [-120, 160, -1.2, 65], [400, 210, 1.57, 48],
  [-1970, 6760, 1.6, 60], [-1240, 7100, .9, 58],
  [-860, 7350, .9, 80], [-475, 7620, .9, 93],
];

export function boatPose(route: BoatRoute, index: number, t: number) {
  const [x, z, yaw, radius] = route;
  const size = z > 3000 ? 1.55 : 1;
  const angle = index * 2.4 + t * (index % 2 ? -1 : 1) * 3 * size / radius;
  const u = radius * Math.cos(angle), v = 2.5 * radius * Math.sin(angle);
  const heading = yaw + Math.atan2(-v / 2.5, 2.5 * u) + (index % 2 ? Math.PI : 0);
  const px = x + Math.cos(yaw) * u + Math.sin(yaw) * v;
  const pz = z - Math.sin(yaw) * u + Math.cos(yaw) * v;
  return { px, pz, heading, size };
}
