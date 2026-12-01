import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildKurilFlyover(ctx: LandmarkBuildContext) {
  const { toLocal, addSweptBox, group, paleConcrete, roofGrey, concrete, addCylinder, addBox, solid } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Kuril Flyover: one-lane box-girder ramps (8.5 m, 1.6 m deep, pale
  // concrete with parapets) on single round piers with hammerheads, tying
  // a knot over Airport Road, the rail line and the ponds in its loops
  // (map water). The three chains join the ten OSM ways named "Kuril
  // Flyover" end to end; heights run from the free ground ends up to layer
  // 1 (8 m) and layer 2 (15 m). Heading 0, so local axes are world axes.
  boundsCollider = false;
  type Ramp = { points: Array<[number, number]>; heights: Array<[number, number]> };
  const RAMPS: Ramp[] = [
    // 1207428605 (ground) → 316785308 (layer 1, the 470 m hook) → 1207086854.
    {
      points: [[23.8203951, 90.4170930], [23.8206336, 90.4173414], [23.8210005, 90.4178943], [23.8210704, 90.4180041], [23.8211315, 90.4180929], [23.8212386, 90.4182394], [23.8213518, 90.4183896], [23.8214946, 90.4185815], [23.8216086, 90.4187333], [23.8216581, 90.4187971], [23.8217236, 90.4188689], [23.8217941, 90.4189419], [23.8218800, 90.4190288], [23.8219580, 90.4191023], [23.8220193, 90.4191529], [23.8220908, 90.4192031], [23.8221778, 90.4192658], [23.8222272, 90.4193176], [23.8222745, 90.4193753], [23.8223197, 90.4194531], [23.8223522, 90.4195196], [23.8223709, 90.4195736], [23.8223824, 90.4196485], [23.8223842, 90.4197218], [23.8223814, 90.4198201], [23.8223680, 90.4199479], [23.8223414, 90.4200960], [23.8223068, 90.4202861], [23.8222624, 90.4204819], [23.8222351, 90.4205838], [23.8221857, 90.4206958], [23.8221525, 90.4207522], [23.8221122, 90.4207974], [23.8220565, 90.4208504], [23.8220101, 90.4208859], [23.8219567, 90.4209191], [23.8218917, 90.4209432], [23.8218419, 90.4209590], [23.8217505, 90.4209811], [23.8216843, 90.4209808], [23.8216046, 90.4209754], [23.8215629, 90.4209646], [23.8215082, 90.4209533], [23.8214211, 90.4209259], [23.8210697, 90.4207805], [23.8208244, 90.4206646], [23.8207166, 90.4206003], [23.8205928, 90.4205094]],
      heights: [[0, 0.75], [150, 8], [590, 8], [650, 0.75]],
    },
    // 569957263 → 569962327 (layer 1) → 917305509 (layer 2, the hairpin)
    // → 316785309 (layer 1) → 1207086856 (ground).
    {
      points: [[23.8252300, 90.4219105], [23.8251931, 90.4219101], [23.8251330, 90.4219048], [23.8250753, 90.4218873], [23.8250397, 90.4218726], [23.8250017, 90.4218558], [23.8249453, 90.4218256], [23.8249249, 90.4218125], [23.8248869, 90.4217881], [23.8248360, 90.4217590], [23.8247815, 90.4217298], [23.8246207, 90.4216560], [23.8245542, 90.4216229], [23.8244536, 90.4215926], [23.8243671, 90.4215775], [23.8242628, 90.4215625], [23.8229523, 90.4214569], [23.8227876, 90.4214396], [23.8226981, 90.4214261], [23.8226204, 90.4213994], [23.8225684, 90.4213737], [23.8225154, 90.4213366], [23.8224562, 90.4212841], [23.8223970, 90.4212216], [23.8223476, 90.4211484], [23.8223203, 90.4210912], [23.8222988, 90.4210262], [23.8222895, 90.4209625], [23.8222852, 90.4208874], [23.8222893, 90.4207828], [23.8223049, 90.4206338], [23.8223312, 90.4204810], [23.8223637, 90.4203422], [23.8224056, 90.4202026], [23.8224341, 90.4201310], [23.8224849, 90.4200397], [23.8225464, 90.4199676], [23.8226234, 90.4199063], [23.8227005, 90.4198707], [23.8227934, 90.4198412], [23.8228798, 90.4198244], [23.8229586, 90.4198297], [23.8230449, 90.4198408], [23.8231259, 90.4198596], [23.8232375, 90.4198875], [23.8235835, 90.4200186], [23.8237761, 90.4200847], [23.8238554, 90.4201064], [23.8239445, 90.4201315], [23.8240933, 90.4201839], [23.8243009, 90.4202329], [23.8244087, 90.4202551], [23.8245204, 90.4202778], [23.8246263, 90.4203039], [23.8247345, 90.4203233], [23.8248443, 90.4203396], [23.8252082, 90.4203790], [23.8254053, 90.4204313]],
      heights: [[0, 0.75], [81, 7], [170, 15], [390, 15], [792, 0.75]],
    },
    // 316785310 (layer 2 over the expressway) → 1307888384 (ground). Its
    // west end joins ways not in the snapshot, so it is landed there.
    {
      points: [[23.8250362, 90.4211850], [23.8250109, 90.4213417], [23.8250079, 90.4214604], [23.8250186, 90.4215745], [23.8250317, 90.4216448], [23.8250518, 90.4217575], [23.8250975, 90.4219643], [23.8251230, 90.4220852], [23.8251869, 90.4223723], [23.8252434, 90.4226610], [23.8253241, 90.4230412], [23.8255060, 90.4238220], [23.8256522, 90.4244002], [23.8257638, 90.4247858]],
      heights: [[0, 0.75], [100, 15], [193, 15], [377, 0.75]],
    },
  ];
  const DECK_HALF = 4.25;
  const DEPTH = 1.6;
  let bestPerch = -1;
  RAMPS.forEach((ramp, rampIndex) => {
    // Resample to ≤ 9 m steps so the height profile bends smoothly.
    const plan = ramp.points.map(([lat, lon]) => toLocal(lat, lon));
    const samples: Array<{ x: number; z: number; s: number; dx: number; dz: number }> = [];
    let travelled = 0;
    for (let index = 0; index < plan.length - 1; index++) {
      const [ax, az] = plan[index];
      const [bx, bz] = plan[index + 1];
      const length = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(length / 9));
      for (let step = 0; step < steps; step++) {
        const t = step / steps;
        samples.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, s: travelled + length * t, dx: (bx - ax) / length, dz: (bz - az) / length });
      }
      travelled += length;
      if (index === plan.length - 2) samples.push({ x: bx, z: bz, s: travelled, dx: (bx - ax) / length, dz: (bz - az) / length });
    }
    const heightAt = (s: number) => {
      const keys = ramp.heights;
      if (s <= keys[0][0]) return keys[0][1];
      for (let index = 1; index < keys.length; index++) {
        const [s1, h1] = keys[index];
        const [s0, h0] = keys[index - 1];
        if (s <= s1) return h0 + ((h1 - h0) * (s - s0)) / (s1 - s0);
      }
      return keys[keys.length - 1][1];
    };
    const path: QuadPoint[] = samples.map(({ x, z, s }) => [x, heightAt(s), z]);
    addSweptBox(group, path, DECK_HALF, DEPTH, paleConcrete);
    addSweptBox(group, path.map(([x, y, z]) => [x, y + 0.06, z] as QuadPoint), DECK_HALF - 0.6, 0.3, roofGrey);
    for (const side of [-1, 1]) {
      addSweptBox(group, path.map(([x, y, z]) => [x, y + 1, z] as QuadPoint), 0.22, 1.3, concrete, side * (DECK_HALF - 0.22));
    }
    // Piers every ≈30 m wherever the deck is clear of the ground, each a
    // round column under a hammerhead turned square to the deck.
    let nextPier = 12;
    let nextColumn = 0;
    for (const { x, z, s, dx, dz } of samples) {
      const top = heightAt(s);
      if (s >= nextPier && top > 3.2) {
        nextPier = s + 30;
        const column = top - DEPTH - 1.5;
        addCylinder(group, 0.9, 0.9, column, [x, column / 2, z], concrete, 8);
        const head = addBox(group, [6.4, 1.5, 2.2], [x, column + 0.75, z], concrete);
        head.rotation.y = Math.atan2(dx, dz);
      }
      if (s >= nextColumn && top > 2.4) {
        // Overlapping columns as wide as the deck and its parapets.
        nextColumn = s + 6;
        solid(x, z, DECK_HALF + 0.8, top + 0.4);
      }
      // The perch: the middle of the layer-2 hairpin (way 917305509).
      if (rampIndex === 1 && bestPerch < 0 && s >= 243) {
        bestPerch = s;
        perchTarget = [x, z];
      }
    }
  });
  return { perchTarget, boundsCollider };
}
