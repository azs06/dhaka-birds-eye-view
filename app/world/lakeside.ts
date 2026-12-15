import * as THREE from "three";
import { pointInPolygon, smoothRange } from "../lib/math";
import type { LifeBatch } from "./life-batch";
import type { MapPoint, OsmMapData } from "./types";
import { waterSky } from "./water";

import { routes, boatPose, type BoatRoute } from "./boat-routes";

function boat({ pose, face }: LifeBatch, route: BoatRoute, index: number, t: number) {
  const { px, pz, heading, size } = boatPose(route, index, t);
  pose(px, .63, pz, heading, size);
  for (const s of [-1, 1]) {
    face(0xa7d0cb, [s, 0, -3], [s * 5, 0, -15], [s * 3.9, 0, -14]);
  }
  pose(px, .54 + .08 * Math.sin(t * 2 + index), pz, heading, size);
  const canvas = [0xd45b35, 0x259794, 0xeab548, 0x477ab8][index % 4];
  for (const s of [-1, 1]) {
    face(0x492d24, [s, -.3, -3], [s, -.3, 3], [1.5 * s, 1, 3], [1.5 * s, 1, -3]);
    face(0xc89459, [0, 1, -3], [1.5 * s, 1, -3], [1.5 * s, 1, 3], [0, 1, 3]);
    face(canvas, [0, 2.9, -2.4], [0, 2.9, 1.5], [1.55 * s, 2.3, 1.5], [1.55 * s, 2.3, -2.4]);
    face(0x243437, [s, 1, -2.4], [s, 1, 1.5], [s, 2.4, 1.5], [s, 2.4, -2.4]);
    face(0xa96839, [-1.5, 1, s * 3], [1.5, 1, s * 3], [0, 1.6, s * 6.7]);
    for (const side of [-1, 1]) {
      face(0x533527, [side, -.3, s * 3], [side * 1.5, 1, s * 3], [0, 1.6, s * 6.7], [0, -.3, s * 5]);
    }
  }
}

export function addLakeside(parent: THREE.Group, water: OsmMapData["water"], lite: boolean) {
  const banks: MapPoint[] = [];
  const channels = new Map<number, MapPoint[]>();
  for (const feature of water) {
    if (!feature.area) continue;
    channels.set(feature.id, feature.points);
    if (![315929350, 1000225620600].includes(feature.id)) continue;
    for (const p of feature.points) {
      const last = banks.at(-1);
      if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 55) banks.push(p);
    }
  }
  const paths = routes.filter((route, index) => {
    const [x, z] = route;
    const bank = channels.get(z > 3000 ? 1000534720500 : 315929350);
    if (!bank || !pointInPolygon(x, z, bank)) return false;
    // A live shoreline can differ from the bundled map.
    const period = 2 * Math.PI * route[3] / (3 * (z > 3000 ? 1.55 : 1));
    for (let step = 0; step < 32; step++) {
      const { px, pz } = boatPose(route, index, step * period / 32);
      if (!pointInPolygon(px, pz, bank)) return false;
    }
    return true;
  });
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array((lite ? 96 : 320) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", positions);
  const glow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { strength: { value: 0 }, time: { value: 0 } },
    vertexShader: `
      uniform float time;
      varying float pulse;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * p;
        pulse = .5 + .5*sin(position.x*.17 + time*2.8);
        gl_PointSize = clamp(660./max(1.,-p.z), 3., 15.);
      }`,
    fragmentShader: `
      uniform float strength;
      varying float pulse;
      void main() {
        float r = max(0.,1.-2.*length(gl_PointCoord-.5));
        gl_FragColor = vec4(1.,.87,.28,strength*pulse*r*r*1.8);
      }`,
  });
  const lights = new THREE.Points(geometry, glow);
  lights.name = "Lakeside fireflies";
  lights.frustumCulled = false;
  lights.visible = false;
  parent.add(lights);
  return (batch: LifeBatch, anchor: THREE.Vector3, time: number) => {
    paths.forEach((path, i) => {
      if (Math.hypot(anchor.x - path[0], anchor.z - path[1]) < 1050) boat(batch, path, i, time);
    });
    const sun = waterSky.uWaterSun.value.y;
    const dusk = smoothRange(sun, -.31, -.1) * (1 - smoothRange(sun, -.04, .07));
    lights.visible = false;
    if (dusk <= 0 || anchor.y > 200) return;
    let n = 0;
    for (const [x, z] of banks) {
      if (Math.hypot(x - anchor.x, z - anchor.z) > 230) continue;
      for (let j = 0; j < 12 && n < positions.count; j++) {
        const phase = x + 2.4 * j;
        positions.setXYZ(n++, x + (6 + j) * Math.cos(phase) + 2 * Math.sin(time + phase),
          3.5 + 2 * Math.sin(phase * 3 + time * .6), z + 10 * Math.sin(phase) + Math.cos(time + phase));
      }
    }
    lights.visible = n > 0;
    glow.uniforms.strength.value = dusk * (1 - waterSky.uWaterRain.value);
    glow.uniforms.time.value = time;
    geometry.setDrawRange(0, n);
    positions.needsUpdate = n > 0;
  };
}
