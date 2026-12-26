import { pointInPolygon } from "../../lib/math";
import type { MapPoint } from "../types";
import { landwardEdges, type ShoreBanks } from "../shore-field";
import { createWaterMaterial } from "../water";
import * as THREE from "three";
import type { WaterRibbon } from "../types";
import type { CityContext } from "./context";

export function addHatirjheelLake(city: CityContext) {
  const { scene, random, fallbackWorld } = city;
  const waterShape = new THREE.Shape();
  const top: THREE.Vector2[] = [];
  const bottom: THREE.Vector2[] = [];
  for (let x = -1000; x <= 1000; x += 80) {
    const bend = Math.sin(x * 0.0042) * 90 + Math.sin(x * 0.009) * 24;
    const width = 105 + Math.sin(x * 0.006 + 1) * 28;
    top.push(new THREE.Vector2(x, bend + width));
    bottom.push(new THREE.Vector2(x, bend - width));
  }
  waterShape.moveTo(top[0].x, top[0].y);
  top.slice(1).forEach((p) => waterShape.lineTo(p.x, p.y));
  bottom.reverse().forEach((p) => waterShape.lineTo(p.x, p.y));
  waterShape.closePath();
  const bank = [...top, ...bottom].map(({ x, y }): MapPoint => [x, -y]);
  const shoreBanks: ShoreBanks = [];
  landwardEdges(bank, () => false, shoreBanks);
  scene.userData.shoreBanks = shoreBanks;
  scene.userData.openWater = (x: number, z: number) =>
    Math.abs(x + 590) > 22 && Math.abs(x + 70) > 22 && Math.abs(x - 510) > 22 && pointInPolygon(x, z, bank);
  const water = new THREE.Mesh(
    new THREE.ShapeGeometry(waterShape),
    createWaterMaterial({
      color: 0x48665a,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.7,
      clearcoatRoughness: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
      alphaHash: true,
    }, [bank]),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.45;
  water.receiveShadow = true;
  water.name = "Hatirjheel Lake";
  fallbackWorld.add(water);

  const waterRibbons: WaterRibbon[] = [];
  const ribbonGeometry = new THREE.PlaneGeometry(54, 1.25);
  for (let i = 0; i < 52; i++) {
    const x = -980 + random() * 1960;
    const center = Math.sin(x * 0.0042) * 90 + Math.sin(x * 0.009) * 24;
    const ribbon = new THREE.Mesh(
      ribbonGeometry,
      new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xc9e1d7 : 0x7eb7b2,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    ribbon.rotation.x = -Math.PI / 2;
    ribbon.rotation.z = (random() - 0.5) * 0.14;
    ribbon.scale.x = 0.45 + random() * 1.15;
    ribbon.position.set(x, 0.58 + random() * 0.025, center + (random() - 0.5) * 125);
    ribbon.userData.phase = random() * Math.PI * 2;
    fallbackWorld.add(ribbon);
    waterRibbons.push(ribbon);
  }
  scene.userData.waterRibbons = waterRibbons;
}
