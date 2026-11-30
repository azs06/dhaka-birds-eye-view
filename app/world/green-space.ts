import { coordinatesToWorld } from "./geo";
import { type DhakaLandmark, LANDMARK_MODULE_BY_KIND } from "./landmark-data";

// Major real Dhaka green parks & urban lungs. Anchoring greenery to actual
// Dhaka parks lets the rest of the ground read as dense concrete/brick urban
// fabric instead of a forest.
type DhakaParkRow = { name: string; lat: number; lon: number; rx: number; rz: number; angle: number; hasLoop: boolean; wooded?: boolean; understory?: boolean };
export const DHAKA_PARKS = ([
  { name: "Ramna Park", lat: 23.7378, lon: 90.4007, rx: 225, rz: 260, angle: 0.12, hasLoop: false },
  { name: "Suhrawardy Udyan", lat: 23.7332, lon: 90.3992, rx: 155, rz: 255, angle: 0.08, hasLoop: false },
  // OSM 24448418 (838 × 374 m, centroid 23.7658, 90.3797): woodland round the
  // mausoleum and along both banks of Crescent Lake.
  { name: "Zia Udyan", lat: 23.7661, lon: 90.3793, rx: 330, rz: 135, angle: 0.03, hasLoop: false },
  { name: "National Botanical Garden", lat: 23.8211, lon: 90.3478, rx: 460, rz: 350, angle: 0.1, hasLoop: false },
  // OSM 987024670: the zoo runs ≈1.3 km N–S between its North and South
  // lakes, from the Beribadh road on the west to the main gate on the east.
  { name: "Bangladesh National Zoo", lat: 23.812605, lon: 90.344937, rx: 285, rz: 690, angle: 0, hasLoop: false },
  // West of the Airport Road bend, round the course's three lakes (OSM
  // 188564504–6): fairways under belts of old trees.
  { name: "Kurmitola Golf Club", lat: 23.8190, lon: 90.4040, rx: 290, rz: 370, angle: -0.18, hasLoop: true, wooded: true },
  { name: "Sher-e-Bangla Nagar North Lawn", lat: 23.7642, lon: 90.3785, rx: 280, rz: 100, angle: 0, hasLoop: false },
  // One sweep of open lawn from the flanks of the Sangsad South Plaza down to Manik Mia Avenue.
  { name: "Sher-e-Bangla Nagar South Lawn", lat: 23.7590, lon: 90.3786, rx: 270, rz: 235, angle: 0, hasLoop: false },
  { name: "Dhaka University Mall Green", lat: 23.7322, lon: 90.3940, rx: 120, rz: 145, angle: 0.15, hasLoop: false },
  { name: "Curzon Hall Garden", lat: 23.7266, lon: 90.4034, rx: 105, rz: 85, angle: 0.05, hasLoop: false },
  // Continuous greenbelt hugging the winding crescent of Dhanmondi Lake
  { name: "Dhanmondi Lake North Park", lat: 23.7506, lon: 90.3766, rx: 95, rz: 195, angle: 0.14, hasLoop: false },
  { name: "Dhanmondi Rabindra Sarobar", lat: 23.7458, lon: 90.3768, rx: 110, rz: 200, angle: 0.22, hasLoop: false },
  { name: "Dhanmondi Lake South Park", lat: 23.7414, lon: 90.3752, rx: 90, rz: 185, angle: -0.16, hasLoop: false },
  { name: "Justice Shahabuddin Park", lat: 23.7907, lon: 90.4152, rx: 78, rz: 105, angle: 0.05, hasLoop: false },
  { name: "Gulshan Tank Park", lat: 23.7988, lon: 90.4158, rx: 72, rz: 92, angle: 0, hasLoop: false },
  { name: "Tajuddin Ahmad Smriti Park", lat: 23.7882, lon: 90.4168, rx: 62, rz: 78, angle: 0, hasLoop: false },
  { name: "Banani Lake Park", lat: 23.7925, lon: 90.4042, rx: 68, rz: 95, angle: -0.1, hasLoop: false },
  { name: "Baridhara Park", lat: 23.8038, lon: 90.4212, rx: 62, rz: 82, angle: 0, hasLoop: false },
  { name: "Uttara Sector 3 & 7 Park", lat: 23.8685, lon: 90.3995, rx: 85, rz: 135, angle: 0.05, hasLoop: false },
  { name: "Osmani Udyan", lat: 23.7267, lon: 90.4071, rx: 105, rz: 78, angle: 0, hasLoop: false },
  // OSM 34597180: a 229 m strip running NNE beside Narinda Road.
  { name: "Baldha Garden", lat: 23.716829, lon: 90.419405, rx: 32, rz: 115, angle: 0.26, hasLoop: false },
  // OSM 34339923: a 101 × 53 m oval of old trees inside its railing.
  { name: "Bahadur Shah Park", lat: 23.709228, lon: 90.412342, rx: 27, rz: 50, angle: 0.03, hasLoop: false },
  // OSM 31664637 (373 × 268 m), round the promenade being built there.
  { name: "Shishu Park Grounds", lat: 23.736772, lon: 90.397785, rx: 180, rz: 125, angle: 0, hasLoop: false },
  { name: "Shishu Mela Grounds", lat: 23.773007, lon: 90.36788, rx: 30, rz: 42, angle: -0.33, hasLoop: false },
  // OSM 236956073's south lobe, round the Batamul lawn down to the Star Gate.
  // Appended last: park trees are seeded by index.
  // Reaches past the tip of the lake's south arm (OSM 31664577 / 941967046).
  { name: "Ramna Park South", lat: 23.7350, lon: 90.4026, rx: 175, rz: 145, angle: 0, hasLoop: false },
  // The old Military Museum grounds (OSM site 232998223) round the new hall.
  { name: "Military Museum Grounds", lat: 23.763792, lon: 90.385691, rx: 100, rz: 92, angle: 0, hasLoop: false },
  // The Air Force Museum lawn strip (OSM 462486324, long axis 165°).
  { name: "Air Force Museum Lawns", lat: 23.778954, lon: 90.380967, rx: 80, rz: 335, angle: -0.26, hasLoop: false },
  // The formal lawns west of the Prime Minister's Office (OSM 296186028, 296187712).
  { name: "Prime Minister's Office Lawns", lat: 23.768169, lon: 90.390761, rx: 75, rz: 135, angle: 0, hasLoop: false },
  // Ramna's east half, from the lake across to the Kakrail edge.
  { name: "Ramna Park East", lat: 23.7372, lon: 90.4034, rx: 160, rz: 235, angle: 0.12, hasLoop: false },
  // Sher-e-Bangla Nagar: the lawns between the moat and the MP hostels on
  // the east and west shores (the Manik Mia lawns are the South Lawn row).
  { name: "Sher-e-Bangla Nagar West Lawn", lat: 23.7618, lon: 90.3752, rx: 120, rz: 200, angle: 0, hasLoop: false },
  { name: "Sher-e-Bangla Nagar East Lawn", lat: 23.7618, lon: 90.3822, rx: 130, rz: 200, angle: 0, hasLoop: false },
  // Dhaka University, BUET and Dhaka Medical stand among old campus trees,
  // not city blocks: OSM keeps the real halls, the rows add turf and canopy.
  { name: "Dhaka University Arts Campus", lat: 23.7335, lon: 90.3925, rx: 230, rz: 170, angle: 0.1, hasLoop: false },
  { name: "Dhaka University Science Campus", lat: 23.7288, lon: 90.3995, rx: 210, rz: 120, angle: -0.35, hasLoop: false },
  { name: "Shaheed Minar & Medical Grounds", lat: 23.7279, lon: 90.3958, rx: 170, rz: 120, angle: 0, hasLoop: false },
  { name: "BUET Campus", lat: 23.7262, lon: 90.3918, rx: 120, rz: 150, angle: 0, hasLoop: false },
  { name: "Dhaka University Halls", lat: 23.7306, lon: 90.3950, rx: 200, rz: 115, angle: 0, hasLoop: false },
  // West of Airport Road from Banani up to Staff Road the Cantonment is
  // fairways, ponds and woodland, not city blocks (the ponds are map water).
  { name: "Army Golf Club", lat: 23.8010, lon: 90.3957, rx: 400, rz: 440, angle: 0, hasLoop: false, wooded: true },
  // `understory` swaps the lawn for dark leaf litter, so the gaps between
  // crowns read as more wood rather than as turf.
  { name: "Cantonment Woods", lat: 23.8100, lon: 90.3975, rx: 370, rz: 470, angle: 0, hasLoop: false, wooded: true, understory: true },
  // The grounds of landmark modules (app/landmarks), after every row above.
  ...[...LANDMARK_MODULE_BY_KIND.values()].flatMap((landmarkModule) => [landmarkModule.park ?? []].flat().map((park) => ({
    name: park.name ?? `${landmarkModule.label} Grounds`,
    lat: park.lat,
    lon: park.lon,
    rx: park.rx,
    rz: park.rz,
    angle: park.angle ?? 0,
    hasLoop: false,
    wooded: park.wooded,
  }))),
] as DhakaParkRow[]).map((park) => {
  const world = coordinatesToWorld(park.lat, park.lon);
  return {
    ...park,
    x: world.x,
    z: world.y,
    cos: Math.cos(-park.angle),
    sin: Math.sin(-park.angle),
    fwdCos: Math.cos(park.angle),
    fwdSin: Math.sin(park.angle),
  };
});

// Campus grounds the generic city must stay out of entirely (world-axis
// lat/lon boxes): Louis Kahn's Sher-e-Bangla Nagar is open lawn, lake and a
// few low brick hostels from Manik Mia Avenue up to the Agargaon road.
export const DHAKA_OPEN_GROUNDS = [
  { name: "Sher-e-Bangla Nagar", south: 23.7572, north: 23.7695, west: 90.3730, east: 90.3858 },
].map((ground) => {
  const southWest = coordinatesToWorld(ground.south, ground.west);
  const northEast = coordinatesToWorld(ground.north, ground.east);
  return { minX: southWest.x, maxX: northEast.x, minZ: northEast.y, maxZ: southWest.y };
});

export function inDhakaOpenGround(x: number, z: number, pad = 0) {
  return DHAKA_OPEN_GROUNDS.some((ground) => (
    x > ground.minX - pad && x < ground.maxX + pad && z > ground.minZ - pad && z < ground.maxZ + pad
  ));
}

// Clear ground procedural plots keep from a landmark's solid parts (default
// 16 m): sites that stand in a compound or forecourt keep a wider one.
export const LANDMARK_PLOT_GAP: Partial<Record<DhakaLandmark["kind"], number>> = {
  "baitul-mukarram": 40,
  bcfcc: 40,
  "gulshan-central-mosque": 30,
  "national-museum": 30,
  "sat-gambuj-mosque": 20,
};

export function inDhakaPark(x: number, z: number, pad = 0) {
  for (const park of DHAKA_PARKS) {
    const dx = x - park.x;
    const dz = z - park.z;
    const lx = dx * park.cos - dz * park.sin;
    const lz = dx * park.sin + dz * park.cos;
    const rx = Math.max(1, park.rx + pad);
    const rz = Math.max(1, park.rz + pad);
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1) return true;
  }
  return false;
}

// Neighborhood canopy density anchors independent of building height: leafy
// garden/planned districts (Ramna, DU, Sangsad, Dhanmondi, Gulshan, Banani,
// Uttara, Cantonment) contrast with wall-to-wall masonry cores (Old Dhaka,
// Motijheel, Tejgaon, Kamrangirchar).
const DHAKA_GREEN_ZONES = [
  // Leafy institutional & garden cores
  { name: "Ramna & Mintoo Road", lat: 23.7365, lon: 90.4025, radius: 1_050, weight: 1.85 },
  { name: "Dhaka University & Shahbagh", lat: 23.7305, lon: 90.3955, radius: 1_000, weight: 1.75 },
  { name: "Sangsad & Agargaon", lat: 23.7660, lon: 90.3790, radius: 1_200, weight: 1.65 },
  { name: "Dhaka Cantonment", lat: 23.8180, lon: 90.3940, radius: 1_650, weight: 1.55 },
  { name: "Botanical & Zoo", lat: 23.8145, lon: 90.3455, radius: 1_200, weight: 1.75 },
  // Planned leafy residential & lakeside districts
  { name: "Dhanmondi & Lalmatia", lat: 23.7495, lon: 90.3725, radius: 1_300, weight: 1.38 },
  { name: "Gulshan, Banani & Baridhara", lat: 23.7925, lon: 90.4135, radius: 1_700, weight: 1.35 },
  { name: "Hatirjheel & Niketan", lat: 23.7710, lon: 90.4135, radius: 1_100, weight: 1.28 },
  { name: "Uttara Sectors", lat: 23.8720, lon: 90.3975, radius: 1_800, weight: 1.25 },
  { name: "Bashundhara", lat: 23.8185, lon: 90.4365, radius: 1_400, weight: 1.15 },
  { name: "Mohammadpur", lat: 23.7620, lon: 90.3610, radius: 1_100, weight: 1.02 },
  // Peri-urban riverine belts
  { name: "Diabari", lat: 23.8850, lon: 90.3760, radius: 1_500, weight: 1.22 },
  { name: "Purbachal", lat: 23.8360, lon: 90.4900, radius: 2_200, weight: 1.28 },
  { name: "Demra", lat: 23.7240, lon: 90.4930, radius: 1_700, weight: 1.18 },
  { name: "Keraniganj", lat: 23.6940, lon: 90.3860, radius: 1_600, weight: 1.16 },
  // Hyper-dense masonry & commercial cores
  { name: "Old Dhaka & Sadarghat", lat: 23.7105, lon: 90.4065, radius: 1_300, weight: 0.30 },
  { name: "Kamrangirchar", lat: 23.7160, lon: 90.3655, radius: 950, weight: 0.34 },
  { name: "Motijheel", lat: 23.7275, lon: 90.4205, radius: 850, weight: 0.36 },
  { name: "Tejgaon & Karwan Bazar", lat: 23.7595, lon: 90.3990, radius: 1_000, weight: 0.40 },
  { name: "Farmgate & Moghbazar", lat: 23.7515, lon: 90.4010, radius: 950, weight: 0.50 },
  { name: "Jatrabari", lat: 23.7105, lon: 90.4350, radius: 950, weight: 0.40 },
].map((zone) => {
  const world = coordinatesToWorld(zone.lat, zone.lon);
  return { x: world.x, z: world.y, radius: zone.radius, weight: zone.weight };
});

export function dhakaGreenWeight(x: number, z: number) {
  let weightedSum = 0.80 * 0.35;
  let totalInfluence = 0.35;
  for (const zone of DHAKA_GREEN_ZONES) {
    const dist = Math.hypot(x - zone.x, z - zone.z);
    if (dist >= zone.radius) continue;
    const t = 1 - dist / zone.radius;
    const influence = t * t * (3 - 2 * t);
    weightedSum += zone.weight * influence;
    totalInfluence += influence;
  }
  return weightedSum / totalInfluence;
}
