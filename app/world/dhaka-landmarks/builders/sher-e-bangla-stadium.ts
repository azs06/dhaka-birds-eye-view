import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildSherEBanglaStadium(ctx: LandmarkBuildContext) {
  const {
    group, plantGrey, seatGreen, whiteStone, paleConcrete, addBox, lawn, landmarkLightCanopy, packedEarth,
    addCylinder, solid, peach, solidBox, clearOval,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Sher-e-Bangla National Cricket Stadium, Mirpur: an oval two-tier bowl
  // of green and grey seats split by a white concourse band, a cream back
  // wall, white barrel-vault canopies over the WSW side and NNW end, six
  // floodlight masts, and a striped oval outfield with a tan pitch strip
  // on the 152° axis. Outer ring OSM 121390579 (196 × 249 m), outfield
  // OSM 121390580. Local +Z is the long axis toward 152° (SSE), +X is ENE.
  const STRETCH = 1.3; // the bowl is a circle stretched along local Z
  colliderTop = 1;
  const bowl = new THREE.Group();
  bowl.scale.set(1, 1, STRETCH);
  group.add(bowl);
  const SECTORS = 16;
  const sectorLength = (Math.PI * 2) / SECTORS;
  const ring = (profile: Array<[number, number]>, phiStart: number, phiLength: number, material: THREE.Material, segments = 2) => {
    const mesh = new THREE.Mesh(
      new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments, phiStart, phiLength),
      material,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bowl.add(mesh);
    return mesh;
  };
  for (let sector = 0; sector < SECTORS; sector++) {
    const phi = sector * sectorLength;
    // Profiles run so each face looks toward the field or the sky.
    ring([[84, 9], [77, 4.6], [71, 1.3]], phi, sectorLength, sector % 2 ? plantGrey : seatGreen);
    ring([[96, 20], [90, 15.5], [84, 11]], phi, sectorLength, sector % 4 === 1 ? plantGrey : seatGreen);
  }
  ring([[84, 11], [84, 9]], 0, Math.PI * 2, whiteStone, 32);
  ring([[71, 1.3], [70, 1.3], [70, 0]], 0, Math.PI * 2, whiteStone, 32);
  ring([[98.5, 0], [98.5, 22.5], [96, 22.5], [96, 20]], 0, Math.PI * 2, paleConcrete, 32);
  // A row of dark openings round the outside of the back wall.
  for (let index = 0; index < 48; index++) {
    const phi = (index / 48) * Math.PI * 2;
    const opening = addBox(bowl, [4.4, 2.2, 0.3], [Math.sin(phi) * 98.6, 17.5, Math.cos(phi) * 98.6], plantGrey);
    opening.rotation.y = phi;
    opening.castShadow = false;
  }
  // Outfield: an oval of mown grass with lighter stripes, the square and
  // its tan pitch strip down the long axis.
  const field = new THREE.Mesh(new THREE.CircleGeometry(70, 40), lawn);
  field.rotation.x = -Math.PI / 2;
  field.position.y = 0.1;
  field.receiveShadow = true;
  bowl.add(field);
  for (let band = -6; band <= 6; band += 2) {
    const z = band * 7.4;
    const halfWidth = Math.sqrt(Math.max(0, 69.5 ** 2 - (z / 0.98) ** 2)) * 0.995;
    addBox(bowl, [halfWidth * 2, 0.06, 7.4], [0, 0.16, z], landmarkLightCanopy).castShadow = false;
  }
  addBox(group, [3.2, 0.1, 22], [0, 0.24, 0], packedEarth).castShadow = false;
  addBox(group, [9, 0.06, 26], [0, 0.2, 0], landmarkLightCanopy).castShadow = false;
  // Point on the outer ellipse (radius r before stretching) at angle phi.
  const onOval = (r: number, phi: number): [number, number] => [Math.sin(phi) * r, Math.cos(phi) * r * STRETCH];
  // Tensile canopies: white barrel-vault bays over the WSW long side
  // (local -X) and round the NNW end (local -Z), tilting up to the field.
  const vault = new THREE.CylinderGeometry(5.6, 5.6, 10.5, 6, 1, true, Math.PI / 2, Math.PI);
  const CANOPY_FROM = Math.PI * 0.62;
  const CANOPY_TO = Math.PI * 1.72;
  const BAYS = 22;
  for (let bay = 0; bay < BAYS; bay++) {
    const phi = CANOPY_FROM + ((bay + 0.5) / BAYS) * (CANOPY_TO - CANOPY_FROM);
    const [x, z] = onOval(91, phi);
    const [ix, iz] = onOval(85, phi);
    const holder = new THREE.Group();
    holder.position.set(x, 24.2, z);
    holder.rotation.y = Math.atan2(ix - x, iz - z);
    group.add(holder);
    const shell = new THREE.Mesh(vault, whiteStone);
    shell.rotation.set(Math.PI / 2 - 0.16, 0, 0);
    shell.scale.set(1, 1, 0.28);
    shell.castShadow = true;
    holder.add(shell);
    addCylinder(holder, 0.22, 0.22, 7, [5.5, 1.6, -4], whiteStone, 5);
    addCylinder(holder, 0.35, 0.4, 4.5, [5.5, -2.1, -5.2], plantGrey, 5);
  }
  // Six floodlight masts on an oval 20 m outside the bowl, each with a
  // lamp frame tipped toward the centre.
  let northMast: [number, number] = [0, 0];
  for (let mast = 0; mast < 6; mast++) {
    const phi = Math.PI / 6 + (mast * Math.PI) / 3;
    const [x, z] = [Math.sin(phi) * 118, Math.cos(phi) * 150];
    addCylinder(group, 0.7, 1.3, 50, [x, 25, z], plantGrey, 6);
    const head = new THREE.Group();
    head.position.set(x, 50, z);
    head.rotation.y = Math.atan2(-x, -z);
    group.add(head);
    const lamps = addBox(head, [10, 6, 1], [0, 2, 0.6], whiteStone);
    lamps.rotation.x = 0.45;
    addBox(head, [10.4, 0.5, 2.2], [0, -0.9, 0], plantGrey);
    solid(x, z, 5.5, 52);
    if (Math.abs(phi - (5 * Math.PI) / 6) < 0.01) northMast = [x, z];
  }
  // Pale-yellow four-storey club house built into the SSE end.
  addBox(group, [60, 14, 13], [0, 7, 130], peach);
  addBox(group, [61, 0.8, 14], [0, 14.4, 130], paleConcrete);
  for (let floor = 0; floor < 4; floor++) {
    addBox(group, [56, 1.3, 0.3], [0, 2.4 + floor * 3.3, 136.6], plantGrey).castShadow = false;
  }
  // The stands are struck as a ring of columns; the field stays open so the
  // bird can drop into the bowl. The perch is the north mast's lamp frame.
  // 48 columns on the upper tier's mid line overlap all round the ring
  // and reach from the tier's inner lip to the back wall.
  for (let index = 0; index < 56; index++) {
    const [x, z] = onOval(92, (index / 56) * Math.PI * 2);
    solid(x, z, 11, 22.5);
  }
  // The club house at the SSE end.
  solidBox(0, 130, 31, 7.5, 14.8);
  clearOval(0, 0, 105, 105 * STRETCH, 14);
  perchTarget = northMast;
  return { colliderTop, perchTarget };
}
