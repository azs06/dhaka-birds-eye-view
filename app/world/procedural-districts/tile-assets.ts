import * as THREE from "three";
import { TREE_PERCH_CELL_SIZE } from "../../flight/constants";
import type { BuildingCollider, Perch } from "../colliders";
import {
  applyFoliageWind,
  createFoliageCardGeometry,
  createFoliageClusterGeometry,
  foliageLite,
  getLeafCardTexture,
} from "../foliage";
import { applyNightWindows } from "../night-windows";

/** Geometries, materials and palettes every district tile shares, plus the tree perch grid. */
export function createTileAssets(scene: THREE.Scene) {
  // Every building and stair head stands on something, so the unit box drops
  // its never-seen underside: 10 triangles per instance instead of 12.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const boxIndex = Array.from(unitBox.getIndex()?.array ?? []);
  unitBox.setIndex([...boxIndex.slice(0, 18), ...boxIndex.slice(24)]);
  unitBox.clearGroups();
  const foliageGeometry = createFoliageClusterGeometry();
  const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.72, 1, 6);
  // One white, night-windowed material for every procedural building; the
  // colour comes per instance from the Dhaka masonry palette below.
  const buildingMaterial = applyNightWindows(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.01 }), 0.5, true);
  const landmarkColliders = (scene.userData.landmarkColliders as BuildingCollider[] | undefined) ?? [];
  const shadeColor = new THREE.Color();
  // Trunks, limbs, palm fronds and banana leaves share one instanced mesh;
  // the colour comes per instance.
  const trunkMaterial = applyFoliageWind(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), { rooted: true, bark: true, lamp: true });
  const barkColor = new THREE.Color(0x5d4739);
  const palmTrunkColor = new THREE.Color(0x8a7a63);
  const palmFrondPalette = [0x6b9a3c, 0x5f8f36, 0x78a443].map((color) => new THREE.Color(color));
  const bananaStemColor = new THREE.Color(0x7d9a4a);
  const bananaLeafColor = new THREE.Color(0x8db84c);
  const debdaruPalette = [0x2f5a2f, 0x355f33, 0x2b5530].map((color) => new THREE.Color(color));
  const foliageMaterial = applyFoliageWind(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }),
    { rooted: true, leafUv: true, lamp: true },
  );
  // Leaf-card crowns for tiles near the bird. Phones skip them: cut-out
  // cards cost fill rate and turn off early depth rejection.
  const foliageCardGeometry = foliageLite ? null : createFoliageCardGeometry();
  const foliageCardMaterial = foliageCardGeometry
    ? applyFoliageWind(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      map: getLeafCardTexture(),
      alphaTest: 0.5,
      // With MSAA on, card edges resolve smooth instead of stair-stepped.
      alphaToCoverage: true,
      side: THREE.DoubleSide,
    }), { rooted: true, cards: true, lamp: true })
    : null;
  // Tropical Dhaka canopy palette: mango/banyan shade, mahogany, kadam, koroi,
  // roadside olive, plus flowering Krishnachura, Radhachura, Jarul, and rooftop
  // plants. Mid greens, so the leaf shading has room to make sunlit tops and
  // shaded undersides instead of a near-black mass.
  const foliagePalette = [0x3a6633, 0x44713a, 0x4f7d3f, 0x5a8845, 0x41693a].map((color) => new THREE.Color(color));
  const krishnachuraColor = new THREE.Color(0xc84628);
  const radhachuraColor = new THREE.Color(0xd49b2a);
  const jarulColor = new THREE.Color(0x865494);
  const rooftopGardenPalette = [0x5a8a48, 0x6c9a52, 0x4c7a44].map((color) => new THREE.Color(color));
  const bougainvilleaColor = new THREE.Color(0xa83e6c);
  const bushPalette = [0x4f7a42, 0x5f8a4a, 0x46703e].map((color) => new THREE.Color(color));
  const treePerchGrid = new Map<string, Perch[]>();
  const registerTreePerch = (perch: Perch) => {
    const key = `${Math.floor(perch.position.x / TREE_PERCH_CELL_SIZE)}:${Math.floor(perch.position.z / TREE_PERCH_CELL_SIZE)}`;
    const bucket = treePerchGrid.get(key);
    if (bucket) bucket.push(perch);
    else treePerchGrid.set(key, [perch]);
  };
  return {
    unitBox, foliageGeometry, trunkGeometry, buildingMaterial, landmarkColliders, shadeColor,
    trunkMaterial, barkColor, palmTrunkColor, palmFrondPalette, bananaStemColor, bananaLeafColor,
    debdaruPalette, foliageMaterial, foliageCardGeometry, foliageCardMaterial, foliagePalette,
    krishnachuraColor, radhachuraColor, jarulColor, rooftopGardenPalette, bougainvilleaColor,
    bushPalette, treePerchGrid, registerTreePerch,
  };
}
