import * as THREE from "three";
import { pointInPolygon, smoothRange } from "../lib/math";
import {
  BOAT_SPECS,
  createBoatGeometry,
  createBoatMaterial,
  createBoatWakeGeometry,
  createBoatWakeMaterial,
  type BoatKind,
} from "./boats";
import type { LifeBatch } from "./life-batch";
import type { MapPoint, OsmMapData } from "./types";
import { waterSky } from "./water";
import { routes, boatPose, type BoatRoute } from "./boat-routes";

type ActiveBoat = {
  route: BoatRoute;
  routeIndex: number;
  kind: BoatKind;
  color: THREE.Color;
  phaseOffset: number;
  scaleFactor: number;
  seed: number;
};

const WATERLINE_Y = 0.52;
const WAKE_Y = 0.56;
const BOAT_VIEW_RADIUS = 1350;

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

  const vessels: ActiveBoat[] = [];
  routes.forEach((route, routeIndex) => {
    const [x, z, , radius] = route;
    const river = z > 3000;
    const bank = channels.get(river ? 1000534720500 : 315929350);
    if (!bank || !pointInPolygon(x, z, bank)) return;
    // A live shoreline can differ from the bundled map.
    const period = 2 * Math.PI * radius / (3 * (river ? 1.55 : 1));
    for (let step = 0; step < 32; step++) {
      const { px, pz } = boatPose(route, routeIndex, step * period / 32);
      if (!pointInPolygon(px, pz, bank)) return;
    }

    const addBoat = (kind: BoatKind, phaseOffset: number, scaleFactor: number, paletteOffset: number) => {
      const palette = BOAT_SPECS[kind].palette;
      vessels.push({
        route,
        routeIndex,
        kind,
        color: new THREE.Color(palette[(routeIndex + paletteOffset) % palette.length]),
        phaseOffset,
        scaleFactor,
        seed: routeIndex * 1.73 + paletteOffset * 2.41,
      });
    };

    if (river) {
      // Wide Buriganga circuits pair a motorized river trawler with a country nouka half a lap apart.
      addBoat("trawler", 0, 1.0, 0);
      if (!lite || routeIndex % 2 === 0) addBoat("nouka", period * 0.5, 0.86, 2);
    } else {
      // Hatirjheel Lake combines iconic fiberglass water taxis and traditional wooden nouka.
      const primaryKind: BoatKind = routeIndex % 2 === 0 ? "water-taxi" : "nouka";
      addBoat(primaryKind, 0, primaryKind === "water-taxi" ? 0.96 : 0.92, 0);
      if (radius >= 38 && !lite) {
        const companion: BoatKind = primaryKind === "water-taxi" ? "nouka" : "water-taxi";
        addBoat(companion, period * 0.5, companion === "water-taxi" ? 0.96 : 0.92, 3);
      }
    }
  });

  // Register the shared boat PBR material with the scene's dusk/night glow driver
  // so bow lanterns, nav lights and cabin windows illuminate naturally after sunset.
  const boatMaterial = createBoatMaterial();
  let sceneRoot: THREE.Object3D = parent;
  while (sceneRoot.parent) sceneRoot = sceneRoot.parent;
  if (sceneRoot instanceof THREE.Scene) {
    const nightGlowMaterials = (sceneRoot.userData.nightGlowMaterials as THREE.MeshStandardMaterial[] | undefined)
      ?? (sceneRoot.userData.nightGlowMaterials = []);
    nightGlowMaterials.push(boatMaterial);
  }

  const boatGroup = new THREE.Group();
  boatGroup.name = "Dhaka watercraft";
  parent.add(boatGroup);

  type BoatBucket = {
    mesh: THREE.InstancedMesh;
    colors: THREE.InstancedBufferAttribute;
    visible: number;
  };
  const fleets: Partial<Record<BoatKind, BoatBucket>> = {};
  const fleetList: BoatBucket[] = [];
  const counts: Record<BoatKind, number> = { nouka: 0, "water-taxi": 0, trawler: 0 };
  for (const vessel of vessels) counts[vessel.kind]++;

  const white = new THREE.Color(0xffffff);
  for (const kind of ["nouka", "water-taxi", "trawler"] as const) {
    const cap = counts[kind];
    if (!cap) continue;
    const mesh = new THREE.InstancedMesh(createBoatGeometry(kind), boatMaterial, cap);
    mesh.name = `Dhaka ${kind} fleet`;
    // Moving vessels stay out of the static shadow map so they never leave
    // frozen shadow silhouettes on the water between shadow refreshes.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, white);
    const colors = mesh.instanceColor!;
    colors.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    boatGroup.add(mesh);
    const bucket: BoatBucket = { mesh, colors, visible: 0 };
    fleets[kind] = bucket;
    fleetList.push(bucket);
  }

  const wakeMaterial = createBoatWakeMaterial();
  const wakeMesh = vessels.length > 0
    ? new THREE.InstancedMesh(createBoatWakeGeometry(), wakeMaterial, vessels.length)
    : null;
  if (wakeMesh) {
    wakeMesh.name = "Dhaka watercraft wakes";
    wakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    wakeMesh.frustumCulled = false;
    wakeMesh.renderOrder = 2;
    wakeMesh.count = 0;
    boatGroup.add(wakeMesh);
  }

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const scale = new THREE.Vector3(1, 1, 1);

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

  return (_batch: LifeBatch, anchor: THREE.Vector3, time: number) => {
    for (const fleet of fleetList) fleet.visible = 0;
    let wakeVisible = 0;

    for (const vessel of vessels) {
      if (Math.hypot(anchor.x - vessel.route[0], anchor.z - vessel.route[1]) >= BOAT_VIEW_RADIUS) continue;
      const { px, pz, heading, size } = boatPose(vessel.route, vessel.routeIndex, time + vessel.phaseOffset);
      const boatScale = size * vessel.scaleFactor;

      // Natural water motion: gentle swell heave, slight bow-up cruise trim, and soft wave roll.
      const heave = 0.055 * Math.sin(time * 2.1 + vessel.seed);
      const pitch = -0.018 - 0.02 * Math.cos(time * 1.65 + vessel.seed * 1.3);
      const roll = 0.03 * Math.sin(time * 1.45 + vessel.seed * 0.7);

      const fleet = fleets[vessel.kind];
      if (fleet) {
        const slot = fleet.visible++;
        position.set(px, WATERLINE_Y + heave, pz);
        euler.set(pitch, heading, roll, "YXZ");
        quaternion.setFromEuler(euler);
        scale.setScalar(boatScale);
        matrix.compose(position, quaternion, scale);
        fleet.mesh.setMatrixAt(slot, matrix);
        fleet.colors.setXYZ(slot, vessel.color.r, vessel.color.g, vessel.color.b);
      }

      if (wakeMesh) {
        position.set(px, WAKE_Y, pz);
        euler.set(0, heading, 0, "YXZ");
        quaternion.setFromEuler(euler);
        scale.set(boatScale, 1, boatScale);
        matrix.compose(position, quaternion, scale);
        wakeMesh.setMatrixAt(wakeVisible++, matrix);
      }
    }

    for (const fleet of fleetList) {
      fleet.mesh.count = fleet.visible;
      fleet.mesh.visible = fleet.visible > 0;
      if (!fleet.visible) continue;
      fleet.mesh.instanceMatrix.clearUpdateRanges();
      fleet.mesh.instanceMatrix.addUpdateRange(0, fleet.visible * 16);
      fleet.mesh.instanceMatrix.needsUpdate = true;
      fleet.colors.clearUpdateRanges();
      fleet.colors.addUpdateRange(0, fleet.visible * 3);
      fleet.colors.needsUpdate = true;
    }

    if (wakeMesh) {
      wakeMesh.count = wakeVisible;
      wakeMesh.visible = wakeVisible > 0;
      if (wakeVisible > 0) {
        wakeMesh.instanceMatrix.clearUpdateRanges();
        wakeMesh.instanceMatrix.addUpdateRange(0, wakeVisible * 16);
        wakeMesh.instanceMatrix.needsUpdate = true;
        wakeMaterial.uniforms.uTime.value = time;
        wakeMaterial.uniforms.uDay.value = waterSky.uWaterDay.value;
      }
    }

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
