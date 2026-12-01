import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildBcfcc(ctx: LandmarkBuildContext) {
  const {
    addBox, group, plantGrey, whiteStone, recess, addBeam, glass, addCylinder, peach, pointedArch, roofGrey, lawn,
    water, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Bangladesh-China Friendship Conference Centre (formerly BICC,
  // Agargaon, 2001): one huge, thin grey metal roof plate floating at
  // 23 m over the whole hall, carried on a ring of white round columns
  // whose curved white brackets sweep up to its edge, with a row of
  // shallow white barrel vaults hanging under the eaves and a dark space
  // truss beneath. The hall itself, glass curtain walls between tan-tiled
  // drums at the corners, sits in shadow well inside the roof edge; three
  // pointed-arch portals mark the front. Out front: a fountain pool on the
  // axis and a grid of forty flagpoles on two lawns. Local +Z is the front
  // (east, inferred), +X is north.
  const HX = 73;
  const HZ = 64;
  const EAVE = 22.3;
  colliderTop = 24.2;
  perchTarget = [0, HZ - 4];
  // The roof plate, its white fascia, the dark soffit and the space truss.
  addBox(group, [HX * 2, 1.2, HZ * 2], [0, 23.4, 0], plantGrey);
  addBox(group, [HX * 2 + 0.8, 0.9, HZ * 2 + 0.8], [0, 23, 0], whiteStone);
  addBox(group, [HX * 2 - 6, 0.4, HZ * 2 - 6], [0, EAVE + 0.2, 0], recess);
  for (let z = -54; z <= 54; z += 12) addBox(group, [HX * 2 - 8, 0.5, 0.5], [0, 20.4, z], recess);
  for (let x = -60; x <= 60; x += 12) addBox(group, [0.5, 0.5, HZ * 2 - 8], [x, 20.4, 0], recess);
  for (let x = -60; x <= 60; x += 24) {
    for (let z = -48; z <= 48; z += 24) {
      for (const [dx, dz] of [[6, 6], [-6, 6], [6, -6], [-6, -6]] as const) addBeam(group, [x, 20.4, z], [x + dx, EAVE, z + dz], 0.3, 0.3, recess);
    }
  }
  // The hall: glass curtain walls, tan drums at the corners, tan end blocks.
  addBox(group, [112, 14, 96], [0, 7, 0], glass);
  addBox(group, [104, 4, 88], [0, 16, 0], recess);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) addCylinder(group, 7.5, 7.5, 17, [sx * 54, 8.5, sz * 46], peach, 16);
    addBox(group, [12, 17, 22], [sx * 52, 8.5, 0], peach);
  }
  // Three tall pointed-arch portals in white frames at the front centre.
  for (const x of [-8.5, 0, 8.5]) {
    const frameArch = new THREE.Mesh(pointedArch(7, 13.4), whiteStone);
    frameArch.position.set(x, 0.2, 48.12);
    group.add(frameArch);
    const doorway = new THREE.Mesh(pointedArch(5.4, 12), recess);
    doorway.position.set(x, 0.2, 48.3);
    group.add(doorway);
  }
  // The ring of white columns and their curved brackets, and the barrel
  // vaults between them under the eaves.
  const bracket = new THREE.TorusGeometry(5.6, 0.32, 4, 6, Math.PI / 2);
  const vault = new THREE.CylinderGeometry(5.8, 5.8, 9, 6, 1, true, -Math.PI / 2, Math.PI);
  vault.rotateX(Math.PI / 2);
  vault.scale(1, 0.42, 1);
  const sides = [
    { across: HZ, half: HX, nx: 0, nz: 1 },
    { across: HZ, half: HX, nx: 0, nz: -1 },
    { across: HX, half: HZ, nx: 1, nz: 0 },
    { across: HX, half: HZ, nx: -1, nz: 0 },
  ];
  for (const side of sides) {
    const count = Math.round((side.half * 2 - 14) / 12);
    const spacing = (side.half * 2 - 14) / count;
    const facing = Math.atan2(side.nx, side.nz);
    for (let index = 0; index <= count; index++) {
      const along = -side.half + 7 + index * spacing;
      const inset = side.across - 6;
      const x = side.nz ? along : side.nx * inset;
      const z = side.nz ? side.nz * inset : along;
      addCylinder(group, 0.65, 0.65, 16.7, [x, 8.35, z], whiteStone, 8);
      const holder = new THREE.Group();
      holder.position.set(x + side.nx * 5.6, 16.7, z + side.nz * 5.6);
      holder.rotation.y = facing - Math.PI / 2;
      group.add(holder);
      const rib = new THREE.Mesh(bracket, whiteStone);
      rib.rotation.y = Math.PI;
      holder.add(rib);
      if (index === count) continue;
      const mid = along + spacing / 2;
      const vaultMesh = new THREE.Mesh(vault, whiteStone);
      vaultMesh.position.set(side.nz ? mid : side.nx * (side.across - 7), EAVE, side.nz ? side.nz * (side.across - 7) : mid);
      vaultMesh.rotation.y = facing;
      group.add(vaultMesh);
    }
  }
  // Forecourt: asphalt apron, two flagpole lawns and the fountain pool.
  addBox(group, [140, 0.1, 62], [0, 0.05, HZ + 31], roofGrey).castShadow = false;
  for (const sx of [-1, 1]) {
    addBox(group, [43, 0.24, 22], [sx * 33.5, 0.12, HZ + 17], lawn).castShadow = false;
    for (let row = 0; row < 4; row++) {
      for (let pole = 0; pole < 5; pole++) {
        addCylinder(group, 0.12, 0.14, 16, [sx * (16 + pole * 9), 8.2, HZ + 9 + row * 5.5], whiteStone, 5);
      }
    }
  }
  addBox(group, [31, 0.6, 11], [0, 0.3, HZ + 17], whiteStone);
  addBox(group, [29.4, 0.14, 9.4], [0, 0.62, HZ + 17], water);
  clearSite(0, HZ + 31, 72, 32);
  return { colliderTop, perchTarget };
}
