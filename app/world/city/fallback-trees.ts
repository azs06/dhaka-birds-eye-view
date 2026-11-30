import * as THREE from "three";
import { smoothRange } from "../../lib/math";
import { applyFoliageWind, createFoliageClusterGeometry, spotHash, withTreeRoots } from "../foliage";
import { buildSpeciesTree, type SpeciesTreeSink, type TreeSpecies, type TreeWoodPart } from "../trees";
import type { CityContext } from "./context";

export function addFallbackTrees(city: CityContext, lampBulbTransforms: THREE.Matrix4[]) {
  const { random, fallbackWorld } = city;
  // The offline fallback grows the same Dhaka species as the live city.
  const treeTrunk = new THREE.CylinderGeometry(0.5, 0.72, 1, 6);
  const treeTop = createFoliageClusterGeometry();
  const trunkMaterial = applyFoliageWind(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, alphaHash: true }),
    { rooted: true, bark: true, lamp: true },
  );
  const leafMaterials = [0x40703a, 0x4e7e40, 0x5c8a46, 0xc84628].map(
    (color) => applyFoliageWind(new THREE.MeshStandardMaterial({ color, roughness: 0.86, alphaHash: true }), { rooted: true, leafUv: true, lamp: true }),
  );
  const fallbackWoodColors: Record<TreeWoodPart, THREE.Color> = {
    bark: new THREE.Color(0x5d4739),
    palmTrunk: new THREE.Color(0x8a7a63),
    palmFrond: new THREE.Color(0x6b9a3c),
    bananaStem: new THREE.Color(0x7d9a4a),
    bananaLeaf: new THREE.Color(0x8db84c),
  };
  const trunkMatrices: THREE.Matrix4[] = [];
  const trunkColors: THREE.Color[] = [];
  const trunkRoots: number[] = [];
  const trunkLamps: number[] = [];
  const foliageMatrices: THREE.Matrix4[][] = [[], [], [], []];
  const foliageRoots: number[][] = [[], [], [], []];
  const foliageLamps: number[][] = [[], [], [], []];
  let fallbackRoot: number[] = [];
  let fallbackLamp: number[] = [0, 0, 0, 0];
  let fallbackLeafIndex = 0;
  const fallbackSink: SpeciesTreeSink = {
    wood(p, q, sc, part) {
      trunkMatrices.push(new THREE.Matrix4().compose(p, q, sc));
      trunkColors.push(fallbackWoodColors[part]);
      trunkRoots.push(...fallbackRoot);
      trunkLamps.push(...fallbackLamp);
    },
    leaf(p, q, sc, part) {
      // Debdaru takes the darkest green, a palm heart the lightest.
      const index = part === "debdaru" ? 0 : part === "palmHeart" ? 2 : fallbackLeafIndex === -1 ? Math.floor(random() * 3) : fallbackLeafIndex;
      foliageMatrices[index].push(new THREE.Matrix4().compose(p, q, sc));
      foliageRoots[index].push(...fallbackRoot);
      foliageLamps[index].push(...fallbackLamp);
    },
  };
  /**
   * Ground-plane direction toward the light a tree stands by, then strength:
   * the nearest real street lamp when one is close, otherwise the lake
   * walkway lights for bank trees, or a gate light for about one courtyard
   * tree in four, as in the live city.
   */
  const fallbackTreeLamp = (x: number, z: number, lakeward: number): number[] => {
    let nearest = Infinity;
    let towardX = 0;
    let towardZ = 0;
    for (const bulb of lampBulbTransforms) {
      const dx = bulb.elements[12] - x;
      const dz = bulb.elements[14] - z;
      const distance = Math.hypot(dx, dz);
      if (distance < nearest) {
        nearest = distance;
        towardX = dx / Math.max(distance, 0.001);
        towardZ = dz / Math.max(distance, 0.001);
      }
    }
    if (nearest < 42) return [towardX, towardZ, 1 - smoothRange(nearest, 12, 42) * 0.65, 0];
    if (lakeward !== 0) return [0, lakeward, 0.85 * (0.55 + 0.45 * spotHash(x, z)), 0];
    const roll = spotHash(x * 1.7, z * 0.9);
    if (roll > 0.25) return [0, 0, 0, 0];
    return [Math.cos(roll * 44.9), Math.sin(roll * 44.9), 0.45 + roll, 0];
  };
  const addFallbackTree = (x: number, z: number, mature: boolean, flowering: boolean, lakeward = 0) => {
    const roll = random();
    const species: TreeSpecies = flowering
      ? "rain"
      : mature
        ? (roll < 0.3 ? "palm" : roll < 0.52 ? "rain" : "broadleaf")
        : (roll < 0.2 ? "palm" : roll < 0.35 ? "banana" : roll < 0.45 ? "debdaru" : "broadleaf");
    const treeHeight = mature ? 0.85 + random() * 0.45 : 0.7 + random() * 0.35;
    const radius = mature ? 4.2 + random() * 2.2 : 3.2 + random() * 1.7;
    fallbackRoot = [x, 0, z, 10];
    fallbackLamp = fallbackTreeLamp(x, z, lakeward);
    fallbackLeafIndex = flowering ? 3 : -1;
    const trunkStart = trunkRoots.length;
    const foliageStarts = foliageRoots.map((roots) => roots.length);
    const built = buildSpeciesTree(species, x, 0, z, {
      canopyRadius: species === "rain" ? radius * 1.35 : species === "palm" ? 4.2 : species === "banana" ? 2.6 : species === "debdaru" ? radius * 0.55 : radius,
      trunkHeight: 7.5 * treeHeight,
      trunkThickness: mature ? 1.85 : 1.6,
      blobCount: 2,
    }, random, fallbackSink);
    const fullHeight = Math.max(built.top, 1);
    for (let index = trunkStart + 3; index < trunkRoots.length; index += 4) trunkRoots[index] = fullHeight;
    foliageRoots.forEach((roots, bucket) => {
      for (let index = foliageStarts[bucket] + 3; index < roots.length; index += 4) roots[index] = fullHeight;
    });
  };
  // Line both Hatirjheel embankments so the fallback view opens with lush lakeside greenery.
  for (let i = 0; i < 72; i++) {
    const x = -980 + (i / 71) * 1960 + (random() - 0.5) * 20;
    const lakeCenter = Math.sin(x * 0.0042) * 90 + Math.sin(x * 0.009) * 24;
    const side = i % 2 === 0 ? 1 : -1;
    const z = lakeCenter + side * (122 + random() * 44);
    if (Math.abs(Math.abs(z) - 285) < 28) continue;
    // Bank trees face the lit walkway along the water's edge.
    addFallbackTree(x, z, true, i % 11 === 0, -side);
  }
  // Scatter additional courtyard trees between fallback blocks.
  for (let i = 0; i < 44; i++) {
    const x = (random() - 0.5) * 2100;
    const z = (random() - 0.5) * 1950;
    const lakeCenter = Math.sin(x * 0.0042) * 90;
    if (Math.abs(z - lakeCenter) < 125 || Math.abs(Math.abs(z) - 285) < 28) continue;
    addFallbackTree(x, z, false, false);
  }
  const trunks = new THREE.InstancedMesh(withTreeRoots(treeTrunk, {
    bevTreeRoot: new THREE.InstancedBufferAttribute(new Float32Array(trunkRoots), 4),
    bevLamp: new THREE.InstancedBufferAttribute(new Float32Array(trunkLamps), 4),
  }), trunkMaterial, trunkMatrices.length);
  trunkMatrices.forEach((transform, index) => {
    trunks.setMatrixAt(index, transform);
    trunks.setColorAt(index, trunkColors[index]);
  });
  trunks.instanceMatrix.needsUpdate = true;
  if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
  trunks.castShadow = true;
  fallbackWorld.add(trunks);
  foliageMatrices.forEach((transforms, materialIndex) => {
    const foliage = new THREE.InstancedMesh(withTreeRoots(treeTop, {
      bevTreeRoot: new THREE.InstancedBufferAttribute(new Float32Array(foliageRoots[materialIndex]), 4),
      bevLamp: new THREE.InstancedBufferAttribute(new Float32Array(foliageLamps[materialIndex]), 4),
    }), leafMaterials[materialIndex], transforms.length);
    transforms.forEach((transform, index) => foliage.setMatrixAt(index, transform));
    foliage.instanceMatrix.needsUpdate = true;
    foliage.castShadow = true;
    fallbackWorld.add(foliage);
  });
}
