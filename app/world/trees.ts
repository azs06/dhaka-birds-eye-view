import * as THREE from "three";

// Dhaka's trees by silhouette, so a park, avenue or landmark lawn reads as a
// mix rather than one lollipop repeated: broadleaf domes (mango, jackfruit,
// mahogany), flat-topped rain trees and krishnachura on forked limbs,
// columnar debdaru, coconut palms, and banana clumps. One builder serves the
// streamed city tiles, the baked landmarks and the offline fallback world;
// each passes a sink that turns parts into instances or meshes.
export type TreeSpecies = "broadleaf" | "rain" | "debdaru" | "palm" | "banana";
/** Parts drawn with the unit trunk prism (radius 0.5 top, 0.72 base, height 1). */
export type TreeWoodPart = "bark" | "palmTrunk" | "palmFrond" | "bananaStem" | "bananaLeaf";
/** Parts drawn with the crown cluster geometry. */
type TreeLeafPart = "leaf" | "debdaru" | "palmHeart";
export type SpeciesTreeSink = {
  /** The vectors are scratch objects: copy them, do not keep them. */
  wood: (position: THREE.Vector3, quaternion: THREE.Quaternion, scale: THREE.Vector3, part: TreeWoodPart) => void;
  /** `secondary` marks side pads and small parts a budget-bound sink may draw cheaper. */
  leaf: (position: THREE.Vector3, quaternion: THREE.Quaternion, scale: THREE.Vector3, part: TreeLeafPart, secondary: boolean) => void;
};
type SpeciesTreeOptions = {
  /** Crown radius: umbrella radius, frond length, or column width. */
  canopyRadius: number;
  /** Broadleaf only. */
  trunkHeight?: number;
  trunkThickness?: number;
  blobCount?: number;
  /** Broadleaf crown height over radius; random 0.62-0.86 when unset. */
  blobFlatness?: number;
  /** Rain-tree limbs and palm fronds; random when unset. */
  limbs?: number;
  fronds?: number;
  /** Palm only; random when unset. */
  height?: number;
  lean?: number;
  leanAzimuth?: number;
};
const treePosition = new THREE.Vector3();
const treeQuaternion = new THREE.Quaternion();
const treeScale = new THREE.Vector3();
const treeEuler = new THREE.Euler();
const treeAxisX = new THREE.Vector3();
const treeAxisY = new THREE.Vector3();
const treeAxisZ = new THREE.Vector3();
const treeBasis = new THREE.Matrix4();
const TREE_UP = new THREE.Vector3(0, 1, 0);

/** Builds one tree standing at (x, ground, z); returns its top and perch point. */
export function buildSpeciesTree(
  species: TreeSpecies,
  x: number,
  ground: number,
  z: number,
  options: SpeciesTreeOptions,
  rng: () => number,
  sink: SpeciesTreeSink,
) {
  const p = treePosition;
  const q = treeQuaternion;
  const sc = treeScale;
  // A flattened prism as a palm frond or banana leaf: from the air a flat
  // green blade reads far better than a ball, and it costs one wood part.
  const blade = (bx: number, by: number, bz: number, azimuth: number, elevation: number, length: number, width: number, part: TreeWoodPart) => {
    treeAxisY.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
    treeAxisX.crossVectors(TREE_UP, treeAxisY).normalize();
    treeAxisZ.crossVectors(treeAxisX, treeAxisY);
    q.setFromRotationMatrix(treeBasis.makeBasis(treeAxisX, treeAxisY, treeAxisZ));
    // The prism is wider at its base, which becomes the stalk end.
    p.set(bx + treeAxisY.x * length / 2, by + treeAxisY.y * length / 2, bz + treeAxisY.z * length / 2);
    sc.set(width, length, 0.09);
    sink.wood(p, q, sc, part);
  };
  // A straight wood part from a base point along a direction.
  const limb = (bx: number, by: number, bz: number, dx: number, dy: number, dz: number, length: number, thickness: number, part: TreeWoodPart) => {
    treeAxisY.set(dx, dy, dz).normalize();
    q.setFromUnitVectors(TREE_UP, treeAxisY);
    p.set(bx + treeAxisY.x * length / 2, by + treeAxisY.y * length / 2, bz + treeAxisY.z * length / 2);
    sc.set(thickness, length, thickness);
    sink.wood(p, q, sc, part);
  };
  const { canopyRadius } = options;
  let top = ground;
  let perchX = x;
  let perchZ = z;

  if (species === "palm") {
    // Coconut palm: a slim pale trunk leaning off true, and a crown of
    // drooping fronds round a small leafy heart.
    const height = options.height ?? 9 + rng() * 5;
    const lean = options.lean ?? 0.05 + rng() * 0.16;
    const azimuth = options.leanAzimuth ?? rng() * Math.PI * 2;
    const dx = Math.sin(lean) * Math.cos(azimuth);
    const dz = Math.sin(lean) * Math.sin(azimuth);
    const dy = Math.cos(lean);
    limb(x, ground, z, dx, dy, dz, height, 0.42, "palmTrunk");
    const topX = x + dx * height;
    const topY = ground + dy * height;
    const topZ = z + dz * height;
    const fronds = options.fronds ?? 7 + Math.floor(rng() * 2);
    const turn = rng() * Math.PI * 2;
    for (let frond = 0; frond < fronds; frond++) {
      const frondAzimuth = turn + (frond / fronds) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      // A few young fronds stand up; most arch out and down.
      const elevation = frond % 4 === 0 ? 0.35 + rng() * 0.3 : -(0.18 + rng() * 0.42);
      blade(topX, topY - 0.15, topZ, frondAzimuth, elevation, canopyRadius * (0.85 + rng() * 0.25), 0.62, "palmFrond");
    }
    q.setFromEuler(treeEuler.set(0, rng() * Math.PI * 2, 0));
    p.set(topX, topY + 0.1, topZ);
    sc.set(0.95, 0.75, 0.95);
    sink.leaf(p, q, sc, "palmHeart", true);
    top = topY + 0.8;
    perchX = topX;
    perchZ = topZ;
  } else if (species === "banana") {
    // A clump of banana plants: short green stems with big paddle leaves
    // rising and arching out.
    const plants = 1 + Math.floor(rng() * 3);
    for (let plant = 0; plant < plants; plant++) {
      const px = x + (plant === 0 ? 0 : (rng() - 0.5) * 3.2);
      const pz = z + (plant === 0 ? 0 : (rng() - 0.5) * 3.2);
      const stem = 1.6 + rng() * 1.1;
      limb(px, ground, pz, (rng() - 0.5) * 0.12, 1, (rng() - 0.5) * 0.12, stem, 0.34, "bananaStem");
      const leaves = 5 + Math.floor(rng() * 2);
      const turn = rng() * Math.PI * 2;
      for (let leaf = 0; leaf < leaves; leaf++) {
        const leafAzimuth = turn + (leaf / leaves) * Math.PI * 2 + (rng() - 0.5) * 0.5;
        blade(px, ground + stem - 0.1, pz, leafAzimuth, 0.3 + rng() * 0.55, 2.1 + rng() * 0.8, 0.85, "bananaLeaf");
      }
      top = Math.max(top, ground + stem + 2);
    }
  } else if (species === "rain") {
    // Rain tree / krishnachura: a short stout trunk forking into angled
    // limbs under a wide, flat umbrella of foliage pads.
    const trunkHeight = 2.4 + rng() * 1.4;
    const thickness = 0.8 + rng() * 0.3;
    limb(x, ground, z, 0, 1, 0, trunkHeight, thickness, "bark");
    const forkY = ground + trunkHeight - 0.3;
    const limbs = options.limbs ?? 2 + (rng() < 0.45 ? 1 : 0);
    const turn = rng() * Math.PI * 2;
    const limbLength = canopyRadius * (0.5 + rng() * 0.2);
    const tips: Array<[number, number, number]> = [];
    for (let index = 0; index < limbs; index++) {
      const limbAzimuth = turn + (index / limbs) * Math.PI * 2 + (rng() - 0.5) * 0.5;
      const tilt = 0.55 + rng() * 0.3;
      const dx = Math.cos(limbAzimuth) * Math.sin(tilt);
      const dy = Math.cos(tilt);
      const dz = Math.sin(limbAzimuth) * Math.sin(tilt);
      limb(x, forkY, z, dx, dy, dz, limbLength, thickness * 0.62, "bark");
      tips.push([x + dx * limbLength, forkY + dy * limbLength, z + dz * limbLength]);
    }
    const crownY = Math.max(...tips.map((tip) => tip[1])) + canopyRadius * 0.12;
    const pads: Array<[number, number, number, number]> = [[x, crownY, z, canopyRadius]];
    for (const [tx, ty, tz] of tips) pads.push([tx, ty + canopyRadius * 0.05, tz, canopyRadius * (0.55 + rng() * 0.15)]);
    for (const [index, [px, py, pz, radius]] of pads.entries()) {
      q.setFromEuler(treeEuler.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12));
      p.set(px, py, pz);
      sc.set(radius, radius * (0.26 + rng() * 0.08), radius);
      sink.leaf(p, q, sc, "leaf", index > 0);
      top = Math.max(top, py + radius * 0.3);
    }
  } else if (species === "debdaru") {
    // Debdaru (mast tree): a tall, narrow, dark-green column, as it lines
    // Dhaka's campus roads and avenues.
    const trunkHeight = 2.2 + rng() * 0.8;
    limb(x, ground, z, 0, 1, 0, trunkHeight, 0.42, "bark");
    const width = canopyRadius;
    const column = width * (4.4 + rng() * 1.2);
    const lowerY = ground + trunkHeight + column * 0.3;
    for (const [index, [py, w, h]] of ([[lowerY, width, column * 0.34], [lowerY + column * 0.42, width * 0.72, column * 0.3]] as const).entries()) {
      q.setFromEuler(treeEuler.set(0, rng() * Math.PI * 2, 0));
      p.set(x + (rng() - 0.5) * 0.3, py, z + (rng() - 0.5) * 0.3);
      sc.set(w, h, w);
      sink.leaf(p, q, sc, "debdaru", index > 0);
      top = Math.max(top, py + h * 0.85);
    }
  } else {
    const trunkHeight = options.trunkHeight ?? 6;
    const thickness = options.trunkThickness ?? 0.6;
    q.setFromEuler(treeEuler.set((rng() - 0.5) * 0.08, rng() * Math.PI, (rng() - 0.5) * 0.08));
    p.set(x, ground + trunkHeight / 2, z);
    sc.set(thickness, trunkHeight, thickness);
    sink.wood(p, q, sc, "bark");
    const crownBase = ground + trunkHeight;
    const blobs = options.blobCount ?? 1;
    top = crownBase;
    for (let blob = 0; blob < blobs; blob++) {
      const spread = blob === 0 ? 0 : canopyRadius * (0.34 + rng() * 0.42);
      const angle = rng() * Math.PI * 2;
      const radius = canopyRadius * (blob === 0 ? 1 : 0.62 + rng() * 0.28);
      const height = radius * (options.blobFlatness ?? 0.62 + rng() * 0.24);
      p.set(
        x + Math.cos(angle) * spread,
        crownBase + (blob === 0 ? radius * 0.48 : radius * (0.2 + rng() * 0.55)),
        z + Math.sin(angle) * spread,
      );
      // Crowns stay near upright (a tilted, squashed leaf cluster reads as a
      // leaning slab) and spin freely about the vertical.
      q.setFromEuler(treeEuler.set((rng() - 0.5) * 0.32, rng() * Math.PI * 2, (rng() - 0.5) * 0.32));
      sc.set(radius, height, radius);
      sink.leaf(p, q, sc, "leaf", blob > 0);
      top = Math.max(top, p.y + height * 0.8);
    }
  }
  return { top, perchX, perchZ };
}
