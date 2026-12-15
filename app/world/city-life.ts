import * as THREE from "three";
import { smoothRange } from "../lib/math";
import { collisionCandidates, type BuildingCollider } from "./colliders";
import { FOLIAGE_WIND } from "./foliage";
import { addLakeside } from "./lakeside";
import { createLifeBatch, type LifeBatch } from "./life-batch";
import type { OsmMapData } from "./types";
import { waterSky } from "./water";

type Roof = Pick<BuildingCollider, "x" | "z" | "top">;
type Grid = Map<string, BuildingCollider[]>;
const fabrics = [0xea5042, 0xffbf40, 0x24b5b1, 0xffeee1, 0x4974c8, 0xe65391];

function rooftop(batch: LifeBatch, strings: LifeBatch, roof: Roof, seed: number, t: number, kite: boolean) {
  const { x, z, top } = roof;
  const wind = FOLIAGE_WIND.value;
  const gust = wind.z + .35 * wind.w * Math.sin(t * 2 + seed);
  batch.pose(x, top, z);
  strings.pose(x, top, z);
  for (const s of [-3, 3]) strings.line(0x533729, [s, 0, 0], [s, 3, 0]);
  strings.line(0x533729, [-3, 3, 0], [3, 3, 0]);
  for (let i = 0; i < 4; i++) {
    const u = -2.85 + 1.48 * i;
    const swing = gust * (.75 + .55 * Math.sin(t * 3 + seed + i * .75));
    const h = 1 + .45 * (i % 2) + swing * swing * .35;
    const dx = wind.x * swing, dz = wind.y * swing;
    batch.face(fabrics[(seed + i) % 6], [u, 3, 0], [u + 1.22, 3, 0], [u + 1.22 + dx, h, dz], [u + dx, h, dz + .12]);
  }
  if (!kite) return;
  const yaw = Math.atan2(wind.x, wind.y);
  const drift = 24 + 18 * gust;
  const side = Math.sin(t * .7 + seed) * 7;
  const height = 55 + seed % 60 + gust * 6;
  strings.pose(x, top, z, yaw);
  const mid = height * .5 - 2;
  strings.line(0x796e60, [0, 3, 0], [side * .5, mid, drift * .56]);
  strings.line(0x796e60, [side * .5, mid, drift * .56], [side, height, drift]);
  batch.pose(x + wind.x * drift + wind.y * side, top + height, z + wind.y * drift - wind.x * side, yaw + .5 * Math.sin(seed + t * .65));
  batch.face(fabrics[seed % 6], [0, 4, 1], [-3.4, .6, 0], [0, -4, -1]);
  batch.face(fabrics[(seed + 1) % 6], [0, 4, 1], [3.4, .6, 0], [0, -4, -1]);
  let dx = 0;
  for (let i = 0; i < 7; i++) {
    const next = Math.sin(seed + t * 3 - .9 * i) * (i + 1) * .23;
    const y = -4 - i * 1.3;
    batch.face(fabrics[(seed + i) % 6], [dx - .19, y, i - 1], [dx + .19, y, i - 1],
      [next + .19, y - 1.3, i], [next - .19, y - 1.3, i]);
    dx = next;
  }
}

function bird({ face }: LifeBatch, flap: number, bank: number, raptor: boolean) {
  const body = raptor ? 0x36251e : 0x525568;
  const wing = raptor ? 0x51362a : 0xcad1db;
  for (const s of [-1, 1]) {
    const elbow = flap * .34 + s * bank;
    const tip = flap + s * bank * 2;
    face(body, [0, .16, .95], [s * .22, 0, .25], [0, .1, -.74], [0, -.18, .18]);
    face(wing, [0, 0, .38], [s, elbow, .45], [s, elbow, -.3], [0, 0, -.4]);
    face(body, [s, elbow, .45], [s * (2 - .24 * Math.abs(flap)), tip, -.18], [s, elbow, -.3]);
    face(body, [0, 0, -.3], [.43 * s, 0, -1.12], [0, 0, raptor ? -.78 : -1.16]);
  }
}

// Sample the corridor once when a pair of roofs enters range. Raise the arc
// enough to clear intervening buildings even on a low departure.
function flightArc(a: Roof, b: Roof, grid: Grid) {
  let rise = 40;
  for (let i = 1; i < 32; i++) {
    const f = i / 32, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
    for (const c of collisionCandidates(grid, x, z)) {
      if (Math.abs(c.x - x) > c.halfWidth + 6 || Math.abs(c.z - z) > c.halfDepth + 6) continue;
      rise = Math.max(rise, (c.top - a.top - (b.top - a.top) * f) / Math.sin(Math.PI * f));
    }
  }
  return rise;
}

export function addCityLife(scene: THREE.Scene, roofs: Roof[], water: OsmMapData["water"], lite: boolean) {
  const group = new THREE.Group();
  group.name = "Dhaka city life";
  group.visible = false;
  scene.add(group);
  const batch = createLifeBatch(group, lite ? 6000 : 12000);
  const strings = createLifeBatch(group, 1024, true);
  const lakeside = addLakeside(group, water, lite);
  const districts = new Map<string, Roof[]>();
  const arcs = new Map<Roof, number>();
  const cell = 450;
  for (const r of roofs) {
    const key = Math.floor(r.x / cell) + ":" + Math.floor(r.z / cell);
    const entries = districts.get(key);
    if (entries) entries.push(r);
    else districts.set(key, [r]);
  }
  let last = -1, time = 0;
  return (anchor: THREE.Vector3, grid: Grid, clock: number, flying: boolean, reduced: boolean) => {
    group.visible = flying;
    if (!flying || clock - last < (lite ? .049 : .032)) return;
    if (last >= 0 && !reduced) time += Math.min(clock - last, .1);
    last = clock;
    const day = waterSky.uWaterDay.value;
    lakeside(batch, anchor, time);
    const cx = Math.floor(anchor.x / cell), cz = Math.floor(anchor.z / cell);
    for (let ix = cx - 2; ix <= cx + 2; ix++) for (let iz = cz - 2; iz <= cz + 2; iz++) {
      const local = districts.get(ix + ":" + iz);
      if (!local) continue;
      const a = local[0];
      const seed = Math.abs(Math.round(a.x * 33 + a.z));
      for (const r of local) {
        const oldDhaka = Math.hypot(r.x + 980, r.z - 6740) < 1200;
        const distance = Math.hypot(r.x - anchor.x, r.z - anchor.z);
        const kite = oldDhaka && day > .2 && distance < 650 && Math.round(r.x) % 3 !== 0;
        if (kite || distance < (lite ? 180 : 300)) rooftop(batch, strings, r, Math.abs(Math.round(r.x + r.z)), time, kite);
      }
      if (day < .08 || Math.hypot(a.x - anchor.x, a.z - anchor.z) > 680) continue;
      const angle = time * .16 + seed, radius = 68 + seed % 45;
      batch.pose(a.x + radius * Math.cos(angle), Math.max(127, a.top + 55) + 18 * Math.sin(angle * .6 + seed),
        a.z + radius * Math.sin(angle), -angle, 1.6);
      bird(batch, .06, .23, true);
      const b = local.find(r => Math.hypot(a.x - r.x, a.z - r.z) > 100);
      if (!b) continue;
      if (!arcs.has(a)) arcs.set(a, flightArc(a, b, grid));
      const rise = arcs.get(a)!;
      if (rise > 110) continue;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const speed = 15 / Math.hypot(b.x - a.x, b.z - a.z);
      for (let i = 0; i < (lite ? 3 : 6); i++) {
        const phase = seed + Math.PI * (time * speed - i * .017);
        const f = .5 - .5 * Math.cos(phase);
        const spread = 4 * Math.sin(phase) + (i % 2 ? -1 : 1) * i * (.42 + smoothRange(Math.min(f, 1 - f), 0, .2));
        batch.pose(a.x + (b.x - a.x) * f + Math.cos(yaw) * spread,
          a.top + (b.top - a.top) * f + 4 + rise * Math.sin(Math.PI * f) + i * .54,
          a.z + (b.z - a.z) * f - Math.sin(yaw) * spread, yaw + Math.atan2(8 * Math.cos(phase), Math.sin(phase) * 15 / speed), .82);
        bird(batch, Math.sin(time * 19 + i * 2 + seed) * .93, 0, false);
      }
    }
    const light = .13 + day * .87;
    batch.finish(light);
    strings.finish(light);
  };
}
