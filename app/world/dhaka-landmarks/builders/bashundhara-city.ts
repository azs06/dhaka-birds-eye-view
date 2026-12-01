import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildBashundharaCity(ctx: LandmarkBuildContext) {
  const {
    anchor, slab, ribbonGlass, paleConcrete, silverPanel, plantGrey, walls, addOnWall, group, rectPane, archDark,
    frame, addBox, addCylinder, solid, monumentRed, addLathe, atriumGlass, addArcSlab, whiteStone,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Bashundhara City, Panthapath: a champagne-silver panelled mall podium
  // broken by deep staggered cut-outs, a polished steel drum standing on
  // its roof, the cinema level's curved roof trimmed in red at the west
  // end, and the low spoked glass dome of the central atrium. At the SE
  // corner a cream office slab with punched windows, capped at its east
  // end by a full-height blue glass drum rising from a white wave canopy.
  const MALL = 24448713;
  const ROTUNDA = 1092674471;
  const TOWER = 1092674472;
  const mall = anchor(MALL);
  if (mall) {
    slab(MALL, 0, 4.4, 1.004, ribbonGlass);
    slab(MALL, 4.4, 0.6, 1.022, paleConcrete);
    // Lighter panel bands, not window ribbons: the mall is mostly blind.
    for (const y of [12, 19.5, 27]) slab(MALL, y, 0.7, 1.003, paleConcrete);
    slab(MALL, mall.height, 1.3, 1.006, silverPanel);
    slab(MALL, mall.height + 1.3, 0.08, 0.965, plantGrey);
    // Deep rectangular cut-outs, stacked in a staggered checker.
    walls(MALL).forEach((edge, edgeIndex) => {
      if (edge.length < 16) return;
      const slots = edge.length > 60 ? 4 : edge.length > 34 ? 3 : 2;
      for (let slot = 0; slot < slots; slot++) {
        const along = edge.length * (slot + 0.5) / slots;
        for (const tier of [0, 1]) {
          const level = (edgeIndex + slot + tier * 2) % 3;
          const height = level === 1 ? 7 : 4.5;
          addOnWall(group, edge, along, 7 + level * 3 + tier * 13, rectPane(Math.min(13, edge.length / slots - 3), height), archDark, 0.2);
        }
      }
    });
    const deck = frame(MALL, [0, 1]);
    if (deck) {
      const roofY = mall.height + 1.38;
      for (const [fx, fz, w, h, d] of [
        [0.36, -0.44, 13, 5, 13], [-0.42, -0.5, 14, 4.5, 10], [0.44, 0.3, 12, 4.5, 14], [0.05, -0.6, 10, 3.6, 8],
      ] as const) {
        addBox(deck.g, [w, h, d], [fx * deck.hx, roofY + h / 2, fz * deck.hz], plantGrey);
      }
      // The polished steel drum on the roof, a third of the way along the
      // Panthapath frontage from the west.
      const drumAt: [number, number] = [-deck.hx * 0.33, deck.hz * 0.62];
      addCylinder(deck.g, 4, 4, 11, [drumAt[0], roofY + 5.5, drumAt[1]], silverPanel, 16);
      addCylinder(deck.g, 4.3, 4.3, 0.6, [drumAt[0], roofY + 11.2, drumAt[1]], plantGrey, 16);
      const cos = Math.cos(deck.g.rotation.y);
      const sin = Math.sin(deck.g.rotation.y);
      const drumX = deck.g.position.x + drumAt[0] * cos + drumAt[1] * sin;
      const drumZ = deck.g.position.z - drumAt[0] * sin + drumAt[1] * cos;
      solid(drumX, drumZ, 4, roofY + 11.5);
      perchTarget = [drumX, drumZ];
      // The cinema level at the west end: a curved roof edged in red.
      const cinemaX = -deck.hx + 12;
      const cinemaDepth = deck.hz * 1.3;
      addBox(deck.g, [22, 5, cinemaDepth], [cinemaX, roofY + 2.5, -deck.hz * 0.12], silverPanel);
      addBox(deck.g, [22.6, 1.5, cinemaDepth + 0.6], [cinemaX, roofY + 4.55, -deck.hz * 0.12], monumentRed);
      const curve = new THREE.Mesh(new THREE.CylinderGeometry(cinemaDepth / 2, cinemaDepth / 2, 22, 16, 1, false, -Math.PI / 2, Math.PI), silverPanel);
      curve.geometry.rotateZ(Math.PI / 2);
      curve.geometry.rotateX(-Math.PI / 2);
      curve.scale.set(1, 0.1, 1);
      curve.position.set(cinemaX, roofY + 5.3, -deck.hz * 0.12);
      deck.g.add(curve);
      // The central atrium's low spoked glass dome, 26 m across.
      const radius = 13;
      const rise = 5;
      const profile: Array<[number, number]> = [];
      for (let step = 0; step <= 6; step++) {
        const angle = (step / 6) * Math.PI / 2;
        profile.push([Math.max(0.001, radius * Math.cos(angle)), rise * Math.sin(angle)]);
      }
      addCylinder(deck.g, radius + 0.6, radius + 0.6, 1.2, [0, roofY + 0.6, 0], silverPanel, 24);
      addLathe(deck.g, profile, 24, [0, roofY + 1.2, 0], atriumGlass);
      const rib = new THREE.TorusGeometry(radius * 0.99, 0.18, 3, 8, Math.PI / 2);
      for (let index = 0; index < 12; index++) {
        const mesh = new THREE.Mesh(rib, silverPanel);
        mesh.scale.y = rise / radius;
        mesh.rotation.y = (index / 12) * Math.PI * 2;
        mesh.position.set(0, roofY + 1.2, 0);
        deck.g.add(mesh);
      }
      addCylinder(deck.g, 2.2, 2.4, 0.8, [0, roofY + 1.2 + rise, 0], silverPanel, 12);
    }
    colliderTop = mall.height + 2;
  }
  const rotunda = anchor(ROTUNDA);
  if (rotunda) {
    const radius = Math.min(rotunda.width, rotunda.depth) / 2;
    for (let y = 40; y < rotunda.height - 4; y += 11) slab(ROTUNDA, y, 0.35, 1.01, silverPanel);
    slab(ROTUNDA, rotunda.height, 1.0, 1.025, silverPanel);
    slab(ROTUNDA, rotunda.height + 1.0, 0.08, 0.94, plantGrey);
    // The white wave canopy that sweeps out from the drum's foot at 34 m.
    const waveY = (mall?.height ?? 35) + 1.5;
    for (const [start, length, y] of [[-0.4, 2.2, waveY], [1.8, 1.6, waveY + 1.2]] as const) {
      const wave = addArcSlab(group, radius - 0.6, radius + 4.4, start, length, y, 0.9, whiteStone, 16);
      wave.position.x = rotunda.x;
      wave.position.z = rotunda.z;
    }
    solid(rotunda.x, rotunda.z, radius, rotunda.height + 1);
  }
  const tower = anchor(TOWER);
  if (tower && mall) {
    // Cream panels with small punched windows in groups of four.
    const punched = rectPane(1, 1.6);
    for (const edge of walls(TOWER)) {
      const groups = Math.max(1, Math.round(edge.length / 9));
      for (let g = 0; g < groups; g++) {
        const centre = edge.length * (g + 0.5) / groups;
        for (let y = mall.height + 2; y < tower.height - 3; y += 3.7) {
          for (const offset of [-2.1, -0.7, 0.7, 2.1]) addOnWall(group, edge, centre + offset, y, punched, archDark, 0.16);
        }
      }
    }
    slab(TOWER, tower.height, 1.4, 1.01, paleConcrete);
    slab(TOWER, tower.height + 1.4, 0.08, 0.93, plantGrey);
    addBox(group, [tower.width * 0.3, 3.2, tower.depth * 0.3], [tower.x, tower.height + 3, tower.z], plantGrey);
    solid(tower.x, tower.z, Math.max(tower.width, tower.depth) / 2, tower.height + 4.6);
  }
  return { colliderTop, perchTarget };
}
