import * as THREE from "three";
import { coordinatesToWorld } from "./geo";

// Urban fabric of each Dhaka district: plot size, packing and storey range.
// Old Dhaka and Kamrangirchar are tight low-rise masonry, Mirpur, Mohammadpur
// and Badda are 5–9 storey walk-ups, Dhanmondi and Uttara are planned 6–10
// storey blocks, and Motijheel, Karwan Bazar, Gulshan and Banani mix in towers.
// Lot sizes are in metres along (lotW) and away from (lotD) the street; gap is
// the space between neighbours and lane the alley between plot blocks.
type UrbanStyle = {
  lotW: number;
  lotD: number;
  gap: number;
  lane: number;
  minFloors: number;
  maxFloors: number;
  tower: number;
  towerMin: number;
  towerMax: number;
  organic: number;
  brick: number;
  /** Extra share of low roofs under corrugated tin (informal settlements, sheds). */
  tin: number;
};
const DEFAULT_URBAN_STYLE: UrbanStyle = {
  lotW: 12, lotD: 15, gap: 1.3, lane: 4.6, minFloors: 4, maxFloors: 7, tower: 0, towerMin: 10, towerMax: 14, organic: 0.08, brick: 0.1, tin: 0,
};
const URBAN_STYLE_KEYS = Object.keys(DEFAULT_URBAN_STYLE) as Array<keyof UrbanStyle>;
const DHAKA_URBAN_ZONES = [
  { lat: 23.7120, lon: 90.4050, radius: 1_600, style: { lotW: 9.5, lotD: 12.5, gap: 0.6, lane: 3.4, minFloors: 3, maxFloors: 7, tower: 0, towerMin: 8, towerMax: 10, organic: 0.1, brick: 0.14 } }, // Old Dhaka & Sadarghat
  { lat: 23.7185, lon: 90.3880, radius: 1_100, style: { lotW: 10, lotD: 13, gap: 0.7, lane: 3.6, minFloors: 3, maxFloors: 6, tower: 0, towerMin: 8, towerMax: 10, organic: 0.1, brick: 0.13 } }, // Lalbagh & Chawkbazar
  { lat: 23.7160, lon: 90.3655, radius: 1_000, style: { lotW: 8.5, lotD: 11, gap: 0.8, lane: 3.6, minFloors: 2, maxFloors: 5, tower: 0, towerMin: 6, towerMax: 8, organic: 0.12, brick: 0.15 } }, // Kamrangirchar
  { lat: 23.7105, lon: 90.4350, radius: 1_100, style: { lotW: 11, lotD: 14, gap: 1, lane: 4, minFloors: 4, maxFloors: 8, tower: 0.01, towerMin: 10, towerMax: 13, organic: 0.06, brick: 0.11 } }, // Jatrabari
  { lat: 23.7280, lon: 90.4190, radius: 1_000, style: { lotW: 19, lotD: 22, gap: 2.5, lane: 7, minFloors: 8, maxFloors: 16, tower: 0.3, towerMin: 16, towerMax: 34, organic: 0.02, brick: 0.04 } }, // Motijheel & Dilkusha
  { lat: 23.7370, lon: 90.4130, radius: 900, style: { lotW: 14, lotD: 17, gap: 1.4, lane: 5, minFloors: 6, maxFloors: 12, tower: 0.08, towerMin: 13, towerMax: 20, organic: 0.03, brick: 0.07 } }, // Paltan, Kakrail & Shantinagar
  { lat: 23.7510, lon: 90.3930, radius: 900, style: { lotW: 18, lotD: 21, gap: 2.5, lane: 7, minFloors: 7, maxFloors: 14, tower: 0.25, towerMin: 14, towerMax: 40, organic: 0.02, brick: 0.04 } }, // Karwan Bazar & Panthapath
  { lat: 23.7590, lon: 90.3920, radius: 900, style: { lotW: 14, lotD: 17, gap: 1.4, lane: 5, minFloors: 6, maxFloors: 11, tower: 0.1, towerMin: 12, towerMax: 36, organic: 0.03, brick: 0.07 } }, // Farmgate & Tejgaon
  { lat: 23.7500, lon: 90.4150, radius: 1_300, style: { lotW: 12.5, lotD: 15, gap: 1.2, lane: 4.5, minFloors: 5, maxFloors: 10, tower: 0.04, towerMin: 11, towerMax: 15, organic: 0.05, brick: 0.09 } }, // Moghbazar, Malibagh & Khilgaon
  { lat: 23.7480, lon: 90.3720, radius: 1_300, style: { lotW: 15, lotD: 18, gap: 1.6, lane: 5, minFloors: 6, maxFloors: 10, tower: 0.04, towerMin: 11, towerMax: 15, organic: 0.02, brick: 0.04 } }, // Dhanmondi & Lalmatia
  { lat: 23.7630, lon: 90.3600, radius: 1_300, style: { lotW: 12, lotD: 15, gap: 1.2, lane: 4.5, minFloors: 5, maxFloors: 9, tower: 0.02, towerMin: 10, towerMax: 13, organic: 0.05, brick: 0.09 } }, // Mohammadpur & Shyamoli
  { lat: 23.8040, lon: 90.3650, radius: 2_300, style: { lotW: 12, lotD: 15, gap: 1, lane: 3.8, minFloors: 5, maxFloors: 9, tower: 0.03, towerMin: 10, towerMax: 14, organic: 0.05, brick: 0.08 } }, // Mirpur & Pallabi
  { lat: 23.7930, lon: 90.4150, radius: 1_400, style: { lotW: 19, lotD: 22, gap: 2.2, lane: 6, minFloors: 7, maxFloors: 14, tower: 0.26, towerMin: 14, towerMax: 26, organic: 0.02, brick: 0.03 } }, // Gulshan & Baridhara
  { lat: 23.7900, lon: 90.4020, radius: 1_000, style: { lotW: 17, lotD: 20, gap: 2, lane: 5.5, minFloors: 6, maxFloors: 13, tower: 0.18, towerMin: 13, towerMax: 24, organic: 0.02, brick: 0.04 } }, // Banani & Mohakhali
  { lat: 23.7700, lon: 90.4300, radius: 1_700, style: { lotW: 11.5, lotD: 14.5, gap: 1.1, lane: 4.2, minFloors: 4, maxFloors: 8, tower: 0.01, towerMin: 9, towerMax: 12, organic: 0.06, brick: 0.1 } }, // Badda, Rampura & Banasree
  { lat: 23.8700, lon: 90.3990, radius: 2_000, style: { lotW: 15, lotD: 18, gap: 2.2, lane: 6.5, minFloors: 6, maxFloors: 10, tower: 0.05, towerMin: 11, towerMax: 16, organic: 0.02, brick: 0.05 } }, // Uttara
  { lat: 23.8190, lon: 90.4340, radius: 1_300, style: { lotW: 17, lotD: 20, gap: 2.6, lane: 7, minFloors: 6, maxFloors: 12, tower: 0.08, towerMin: 13, towerMax: 20, organic: 0.02, brick: 0.04 } }, // Bashundhara
  { lat: 23.7222, lon: 90.3958, radius: 700, style: { lotW: 10, lotD: 13, gap: 0.8, lane: 3.8, minFloors: 3, maxFloors: 7, tower: 0, towerMin: 8, towerMax: 10, organic: 0.09, brick: 0.12 } }, // Bakshibazar & Chankharpul
  { lat: 23.7300, lon: 90.3855, radius: 650, style: { lotW: 11, lotD: 14, gap: 1, lane: 4, minFloors: 4, maxFloors: 8, tower: 0.01, towerMin: 9, towerMax: 12, organic: 0.07, brick: 0.1 } }, // Azimpur & Nilkhet
  { lat: 23.7395, lon: 90.3900, radius: 650, style: { lotW: 13, lotD: 16, gap: 1.3, lane: 4.6, minFloors: 5, maxFloors: 10, tower: 0.05, towerMin: 11, towerMax: 16, organic: 0.04, brick: 0.07 } }, // Shahbag, Elephant Road & Katabon
  { lat: 23.7770, lon: 90.3740, radius: 800, style: { lotW: 30, lotD: 24, gap: 9, lane: 14, minFloors: 6, maxFloors: 12, tower: 0.15, towerMin: 13, towerMax: 20, organic: 0.02, brick: 0.03 } }, // Agargaon government offices
  // Dense 5–9 storey walk-up fabric that used to fall to the default style.
  { lat: 23.7320, lon: 90.4350, radius: 1_300, style: { lotW: 11, lotD: 14, gap: 1, lane: 4, minFloors: 5, maxFloors: 9, tower: 0.01, towerMin: 10, towerMax: 13, organic: 0.06, brick: 0.1 } }, // Mugda, Bashabo & Manda
  { lat: 23.7215, lon: 90.4285, radius: 900, style: { lotW: 11, lotD: 14, gap: 1, lane: 4, minFloors: 5, maxFloors: 9, tower: 0.01, towerMin: 10, towerMax: 13, organic: 0.07, brick: 0.11 } }, // Shahjahanpur, Gopibagh & Kamalapur
  { lat: 23.7470, lon: 90.4370, radius: 1_000, style: { lotW: 11.5, lotD: 14.5, gap: 1.1, lane: 4.2, minFloors: 5, maxFloors: 9, tower: 0.01, towerMin: 10, towerMax: 13, organic: 0.06, brick: 0.1 } }, // Khilgaon, Goran & Madartek
  { lat: 23.6990, lon: 90.4290, radius: 1_100, style: { lotW: 10.5, lotD: 13.5, gap: 1, lane: 4, minFloors: 4, maxFloors: 8, tower: 0, towerMin: 9, towerMax: 12, organic: 0.07, brick: 0.12 } }, // Gendaria, Jurain & Postogola
  { lat: 23.7810, lon: 90.3945, radius: 750, style: { lotW: 15, lotD: 18, gap: 1.8, lane: 5.5, minFloors: 5, maxFloors: 9, tower: 0.03, towerMin: 10, towerMax: 14, organic: 0.02, brick: 0.06 } }, // Mohakhali DOHS
  // Tejgaon Industrial Area: long low sheds, godowns and two- to four-storey
  // factory blocks on big plots, with a few newer office towers.
  { lat: 23.7655, lon: 90.4010, radius: 750, style: { lotW: 26, lotD: 34, gap: 4, lane: 9, minFloors: 2, maxFloors: 4, tower: 0.05, towerMin: 8, towerMax: 18, organic: 0.02, brick: 0.06, tin: 0.3 } }, // Tejgaon industrial area
  { lat: 23.7935, lon: 90.3835, radius: 900, style: { lotW: 11.5, lotD: 14.5, gap: 1.1, lane: 4.2, minFloors: 5, maxFloors: 9, tower: 0.01, towerMin: 10, towerMax: 13, organic: 0.06, brick: 0.1 } }, // Kafrul & Ibrahimpur
  { lat: 23.8300, lon: 90.4190, radius: 1_000, style: { lotW: 12, lotD: 15, gap: 1.2, lane: 4.4, minFloors: 5, maxFloors: 9, tower: 0.02, towerMin: 10, towerMax: 14, organic: 0.04, brick: 0.08 } }, // Nikunja & Khilkhet
  { lat: 23.8560, lon: 90.4270, radius: 1_300, style: { lotW: 11.5, lotD: 14.5, gap: 1.2, lane: 4.4, minFloors: 4, maxFloors: 8, tower: 0, towerMin: 9, towerMax: 12, organic: 0.07, brick: 0.1 } }, // Dakshinkhan & Uttarkhan
  { lat: 23.7400, lon: 90.3600, radius: 1_000, style: { lotW: 11, lotD: 14, gap: 1, lane: 4, minFloors: 4, maxFloors: 8, tower: 0.01, towerMin: 9, towerMax: 12, organic: 0.07, brick: 0.12 } }, // Rayerbazar & Hazaribagh
  // Districts that had a label but fell between the zones above.
  { lat: 23.7240, lon: 90.4110, radius: 600, style: { lotW: 13, lotD: 16, gap: 1, lane: 4, minFloors: 5, maxFloors: 11, tower: 0.06, towerMin: 12, towerMax: 18, organic: 0.04, brick: 0.07 } }, // Gulistan: markets and office blocks
  { lat: 23.7167, lon: 90.4167, radius: 650, style: { lotW: 12, lotD: 15, gap: 1, lane: 4.2, minFloors: 5, maxFloors: 10, tower: 0.02, towerMin: 10, towerMax: 14, organic: 0.05, brick: 0.1 } }, // Wari
  { lat: 23.7065, lon: 90.4169, radius: 650, style: { lotW: 10, lotD: 13, gap: 0.7, lane: 3.6, minFloors: 3, maxFloors: 7, tower: 0, towerMin: 8, towerMax: 10, organic: 0.1, brick: 0.13 } }, // Sutrapur & Farashganj
  { lat: 23.7805, lon: 90.3480, radius: 800, style: { lotW: 11, lotD: 14, gap: 1.2, lane: 4.4, minFloors: 2, maxFloors: 6, tower: 0, towerMin: 8, towerMax: 10, organic: 0.1, brick: 0.1, tin: 0.12 } }, // Gabtoli
  { lat: 23.7813, lon: 90.3570, radius: 650, style: { lotW: 11.5, lotD: 14.5, gap: 1.1, lane: 4.2, minFloors: 4, maxFloors: 8, tower: 0.01, towerMin: 9, towerMax: 12, organic: 0.07, brick: 0.1 } }, // Kallyanpur
  { lat: 23.8370, lon: 90.3694, radius: 550, style: { lotW: 16, lotD: 19, gap: 2, lane: 6, minFloors: 6, maxFloors: 8, tower: 0, towerMin: 9, towerMax: 10, organic: 0.01, brick: 0.03 } }, // Mirpur DOHS: planned six- to eight-storey blocks
  { lat: 23.6850, lon: 90.4465, radius: 1_000, style: { lotW: 12, lotD: 15, gap: 1.2, lane: 4.4, minFloors: 3, maxFloors: 7, tower: 0, towerMin: 8, towerMax: 10, organic: 0.08, brick: 0.12, tin: 0.08 } }, // Shyampur
  { lat: 23.8915, lon: 90.4023, radius: 1_200, style: { lotW: 13, lotD: 16, gap: 1.4, lane: 4.6, minFloors: 3, maxFloors: 7, tower: 0, towerMin: 8, towerMax: 10, organic: 0.06, brick: 0.1, tin: 0.06 } }, // Tongi
  { lat: 23.8975, lon: 90.3243, radius: 1_400, style: { lotW: 18, lotD: 24, gap: 3, lane: 7, minFloors: 2, maxFloors: 6, tower: 0, towerMin: 8, towerMax: 10, organic: 0.05, brick: 0.08, tin: 0.15 } }, // Ashulia: garment factories among fields
  // Korail, on the west shore of Banani Lake: one- and two-storey tin-roofed
  // shacks packed along narrow lanes (Esri World Imagery), a wedge that is
  // widest at the lake. Three overlapping zones follow its shape; `weight`
  // lets them outvote the taller Banani and Mohakhali fabric round them.
  { lat: 23.7848, lon: 90.4120, radius: 300, weight: 4, style: { lotW: 6, lotD: 8, gap: 0.45, lane: 2.2, minFloors: 2, maxFloors: 2, tower: 0, towerMin: 6, towerMax: 6, organic: 0.3, brick: 0.02, tin: 0.8 } }, // Korail, lake end
  { lat: 23.7843, lon: 90.4088, radius: 260, weight: 4, style: { lotW: 6, lotD: 8, gap: 0.45, lane: 2.2, minFloors: 2, maxFloors: 2, tower: 0, towerMin: 6, towerMax: 6, organic: 0.3, brick: 0.02, tin: 0.8 } }, // Korail, middle
  { lat: 23.7845, lon: 90.4060, radius: 190, weight: 4, style: { lotW: 6, lotD: 8, gap: 0.45, lane: 2.2, minFloors: 2, maxFloors: 2, tower: 0, towerMin: 6, towerMax: 6, organic: 0.3, brick: 0.02, tin: 0.8 } }, // Korail, west tip
].map((zone: { lat: number; lon: number; radius: number; weight?: number; style: Partial<UrbanStyle> }) => {
  const world = coordinatesToWorld(zone.lat, zone.lon);
  return { x: world.x, z: world.y, radius: zone.radius, weight: zone.weight ?? 1, style: zone.style };
});

/** Blended district style at a point, plus how strongly any district claims it (0–1). */
export function dhakaUrbanFabric(x: number, z: number) {
  const baseInfluence = 0.3;
  const sums = {} as Record<keyof UrbanStyle, number>;
  for (const key of URBAN_STYLE_KEYS) sums[key] = DEFAULT_URBAN_STYLE[key] * baseInfluence;
  let totalInfluence = baseInfluence;
  let strongest = 0;
  for (const zone of DHAKA_URBAN_ZONES) {
    const dist = Math.hypot(x - zone.x, z - zone.z);
    if (dist >= zone.radius) continue;
    const t = 1 - dist / zone.radius;
    const influence = t * t * (3 - 2 * t);
    const weighted = influence * zone.weight;
    for (const key of URBAN_STYLE_KEYS) sums[key] += (zone.style[key] ?? DEFAULT_URBAN_STYLE[key]) * weighted;
    totalInfluence += weighted;
    strongest = Math.max(strongest, influence);
  }
  for (const key of URBAN_STYLE_KEYS) sums[key] /= totalInfluence;
  return { style: sums as UrbanStyle, zoneInfluence: strongest };
}

// Dhaka masonry palette for procedural buildings, as the city reads from the
// air: a grey-cream crust of sun-bleached plaster and rain-stained concrete,
// the odd pastel repaint, a little dark bare brick, a few teal, sky-blue, mint
// and pink facades, and blue glass or white cladding on towers. The glass
// shades are blue enough for the facade shader to treat them as curtain wall.
const PLASTER_SHADES = [0xd2ccc1, 0xc4beb4, 0xcbbfa8, 0xd9d3c8, 0xbdb8ae, 0xcfcac2, 0xb7b1a6];
const PASTEL_SHADES = [0xd3bba6, 0xc3cab8, 0xbcc5c8, 0xd6c596, 0xcdb0ae];
const ACCENT_SHADES = [0x4f9a96, 0x86b6d6, 0x9fd0b4, 0xdc9aa8, 0x5fa7a2, 0xd9a05f];
const BRICK_SHADES = [0x8a5a4a, 0x7d5245, 0x94624f];
const WEATHERED_SHADES = [0x9a958c, 0x8a867e, 0xa39f97, 0x7f7b74];
const TOWER_SHADES = [0x4a6a80, 0x55788c, 0x3f5a6e, 0x648497, 0xd6d6d0, 0xc9c6bf, 0xe0ddd6, 0xb4b8ba, 0xcfc8b8, 0xa9adb0];
// Corrugated tin over low buildings and plastic rooftop water tanks. These are
// saturated (or near black) on purpose: the facade shader keeps such colours
// and weathers every other roof to concrete grey.
export const TIN_ROOF_SHADES = [0x2a6fbf, 0x2366b0, 0x245fa6, 0x1a7040, 0xa8401f, 0x9a3a1c];
// Informal settlements (styles with tin > 0.45, Korail): mostly rusted brown
// and bare grey sheet, the grey left to weather to concrete, the odd blue one.
export const SETTLEMENT_TIN_SHADES = [0x7a4426, 0x8a4c2a, 0x6b3d24, 0x8d8f8c, 0x7f8280, 0x8d8f8c, 0x2a6fbf];
export const WATER_TANK_SHADES = [0x141416, 0x18181b, 0x1f5fae, 0x141416];

export function pickBuildingShade(target: THREE.Color, style: UrbanStyle, tower: boolean, height: number, random: () => number) {
  const pick = (shades: number[]) => shades[Math.floor(random() * shades.length)];
  const roll = random();
  let hex: number;
  if (tower || (height > 40 && roll < 0.2)) hex = pick(TOWER_SHADES);
  else if (roll < style.brick) hex = pick(BRICK_SHADES);
  else if (roll < style.brick + 0.09) hex = pick(PASTEL_SHADES);
  else if (roll < style.brick + 0.09 + 0.045) hex = pick(ACCENT_SHADES);
  else if (roll < style.brick + 0.135 + 0.2) hex = pick(WEATHERED_SHADES);
  else hex = pick(PLASTER_SHADES);
  return target.setHex(hex).offsetHSL(0, (random() - 0.5) * 0.04, (random() - 0.5) * 0.05);
}

export const FOOTPRINT_CELL = 24;
export const FOOTPRINT_COLUMNS = Math.ceil(460 / FOOTPRINT_CELL) + 1;
