import * as THREE from "three";
import { METRO_GIRDER_HALF_WIDTH, METRO_PIER_CAP_WIDTH, metroGirderSampleCount } from "../metro-corridor";
import { coordinatesToWorld } from "../geo";
import { MRT_LINE_6_STATIONS } from "../landmark-data";
import { freezeStaticTransforms, markMovingTransform } from "../freeze-transforms";
import type { MapPoint } from "../types";
import type { LandmarkToolkit } from "./toolkit";
import type { LandmarkSetup } from "./context";

export type MetroStationSpec = { label: string; x: number; z: number };

export function addMetroLine(ctx: LandmarkToolkit & Pick<LandmarkSetup, "root" | "scene">) {
  const {
    unitBox, worldLabels, root, addCylinder, concrete, addBox, whiteStone, paleConcrete, addLabel, darkGlass, recess,
    bakeGroup, scene,
  } = ctx;
  const METRO_DECK_Y = 18;

  const disposeMetroGroup = (group: THREE.Group) => {
    const removedSprites = new Set<THREE.Sprite>();
    group.traverse((object) => {
      if (object instanceof THREE.Sprite) {
        removedSprites.add(object);
        object.material.map?.dispose();
        object.material.dispose();
        return;
      }
      if (object instanceof THREE.Mesh && object.geometry !== unitBox) object.geometry.dispose();
    });
    if (removedSprites.size > 0) {
      for (let i = worldLabels.length - 1; i >= 0; i--) {
        if (removedSprites.has(worldLabels[i].sprite)) worldLabels.splice(i, 1);
      }
    }
    root.remove(group);
  };

  const buildMetro = (centerline: THREE.Vector3[], stationSpecs: MetroStationSpec[]) => {
    const metroRoot = new THREE.Group();
    metroRoot.name = "Dhaka MRT Line 6";
    const metroCurve = new THREE.CatmullRomCurve3(centerline, false, "centripetal", 0.28);
    const curveLength = metroCurve.getLength();
    const guidewayMaterial = new THREE.MeshStandardMaterial({ color: 0xc9c7bd, roughness: 0.78 });
    const metroRed = new THREE.MeshStandardMaterial({ color: 0xb72e36, roughness: 0.58, metalness: 0.18 });
    const metroGlass = new THREE.MeshPhysicalMaterial({ color: 0x365d68, roughness: 0.2, metalness: 0.18, clearcoat: 0.5 });
    const metroSteel = new THREE.MeshStandardMaterial({ color: 0xd2d6d9, roughness: 0.42, metalness: 0.55 });
    const RAIL_TOP_Y = METRO_DECK_Y + 0.9;
    const TRACK_OFFSET = 2.6;

    // Box-girder guideway: one continuous swept rectangular tube along the curve
    // so adjacent spans never overlap on coplanar top/bottom faces and z-fight.
    const GIRDER_SAMPLES = metroGirderSampleCount(curveLength);
    const girderPositions: number[] = [];
    const girderUvs: number[] = [];
    const pushQuad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]) => {
      girderPositions.push(...a, ...b, ...c, ...a, ...c, ...d);
      girderUvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    };
    const girderRings: Array<[[number, number, number], [number, number, number], [number, number, number], [number, number, number]]> = [];
    for (let index = 0; index <= GIRDER_SAMPLES; index++) {
      const u = index / GIRDER_SAMPLES;
      const point = metroCurve.getPointAt(u);
      const tangent = metroCurve.getTangentAt(u);
      const perpLen = Math.hypot(tangent.x, tangent.z) || 1;
      const nx = (-tangent.z / perpLen) * METRO_GIRDER_HALF_WIDTH;
      const nz = (tangent.x / perpLen) * METRO_GIRDER_HALF_WIDTH;
      const topY = point.y;
      const botY = point.y - 2.4;
      girderRings.push([
        [point.x - nx, topY, point.z - nz],
        [point.x + nx, topY, point.z + nz],
        [point.x + nx, botY, point.z + nz],
        [point.x - nx, botY, point.z - nz],
      ]);
    }
    for (let index = 0; index < girderRings.length - 1; index++) {
      const [tl0, tr0, br0, bl0] = girderRings[index];
      const [tl1, tr1, br1, bl1] = girderRings[index + 1];
      pushQuad(tl0, tr0, tr1, tl1); // top
      pushQuad(bl0, bl1, br1, br0); // bottom
      pushQuad(tr0, br0, br1, tr1); // right
      pushQuad(tl0, tl1, bl1, bl0); // left
    }
    if (girderRings.length >= 2) {
      const [tl0, tr0, br0, bl0] = girderRings[0];
      pushQuad(tl0, bl0, br0, tr0);
      const [tln, trn, brn, bln] = girderRings[girderRings.length - 1];
      pushQuad(tln, trn, brn, bln);
    }
    const girderGeometry = new THREE.BufferGeometry();
    girderGeometry.setAttribute("position", new THREE.Float32BufferAttribute(girderPositions, 3));
    girderGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(girderUvs, 2));
    girderGeometry.computeVertexNormals();
    const girderMesh = new THREE.Mesh(girderGeometry, guidewayMaterial);
    girderMesh.castShadow = true;
    girderMesh.receiveShadow = true;
    metroRoot.add(girderMesh);
    // Two running rails sitting on top of the girder deck, offset perpendicular to the track (dual-track).
    const RAIL_SAMPLES = GIRDER_SAMPLES;
    for (const track of [-1, 1]) {
      const railPoints: THREE.Vector3[] = [];
      for (let index = 0; index <= RAIL_SAMPLES; index++) {
        const u = index / RAIL_SAMPLES;
        const p = metroCurve.getPointAt(u);
        const t = metroCurve.getTangentAt(u);
        const perpLength = Math.hypot(t.z, t.x) || 1;
        railPoints.push(new THREE.Vector3(
          p.x + (-t.z / perpLength) * track * TRACK_OFFSET,
          RAIL_TOP_Y,
          p.z + (t.x / perpLength) * track * TRACK_OFFSET,
        ));
      }
      const railCurve = new THREE.CatmullRomCurve3(railPoints, false, "centripetal", 0.5);
      metroRoot.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, RAIL_SAMPLES, 0.4, 5, false), metroRed));
    }
    const PIER_COUNT = Math.max(24, Math.round(curveLength / 260));
    for (let index = 1; index < PIER_COUNT; index++) {
      const u = index / PIER_COUNT;
      const point = metroCurve.getPointAt(u);
      const tangent = metroCurve.getTangentAt(u);
      const pierHeight = Math.max(5, point.y - 0.5);
      addCylinder(metroRoot, 2.4, 3.8, pierHeight, [point.x, pierHeight / 2, point.z], concrete, 8);
      const cap = addBox(metroRoot, [4.2, 2.2, METRO_PIER_CAP_WIDTH], [point.x, point.y - 3, point.z], concrete);
      cap.rotation.y = Math.atan2(-tangent.z, tangent.x);
    }

    // Project each station onto the curve: nearest arc-length parameter wins. Stations
    // further than 200 m from the line are dropped as bad data.
    const PROJECTION_SAMPLES = 1600;
    const stations = stationSpecs
      .map((spec) => {
        let bestU = 0;
        let bestDistanceSquared = Infinity;
        for (let index = 0; index <= PROJECTION_SAMPLES; index++) {
          const sample = metroCurve.getPointAt(index / PROJECTION_SAMPLES);
          const distanceSquared = (sample.x - spec.x) ** 2 + (sample.z - spec.z) ** 2;
          if (distanceSquared < bestDistanceSquared) {
            bestDistanceSquared = distanceSquared;
            bestU = index / PROJECTION_SAMPLES;
          }
        }
        return { label: spec.label, u: bestU, distance: Math.sqrt(bestDistanceSquared) };
      })
      .filter((station) => station.distance < 200)
      .sort((a, b) => a.u - b.u);

    // Elevated station hall: platform deck, glazed sides, a vaulted (arch-profile) roof, and stair blocks to street level.
    const VAULT_RADIUS = 13;
    const VAULT_RISE = 0.55;
    const ROOF_BASE_Y = 11;
    const stationVaultGeometry = new THREE.CylinderGeometry(VAULT_RADIUS, VAULT_RADIUS, 90, 20, 1, true, 0, Math.PI);
    for (const station of stations) {
      const point = metroCurve.getPointAt(station.u);
      const tangent = metroCurve.getTangentAt(station.u);
      const stationGroup = new THREE.Group();
      stationGroup.name = `${station.label} MRT station`;
      stationGroup.position.copy(point);
      stationGroup.rotation.y = Math.atan2(-tangent.z, tangent.x);
      // Platform deck (station long axis runs along local X, over the tracks).
      addBox(stationGroup, [98, 3, 22], [0, 0.5, 0], concrete);
      for (const side of [-1, 1]) addBox(stationGroup, [98, 0.35, 0.6], [0, 2.2, side * 10.4], metroRed);
      // Supporting columns and glazed side walls up to the eaves.
      for (const side of [-1, 1]) {
        for (const x of [-40, -20, 0, 20, 40]) addBox(stationGroup, [1.8, ROOF_BASE_Y - 2, 1.8], [x, (ROOF_BASE_Y + 2) / 2, side * 11.4], concrete);
        addBox(stationGroup, [89.2, ROOF_BASE_Y - 2.3, 0.4], [0, (ROOF_BASE_Y + 2) / 2, side * 11.4], metroGlass);
      }
      for (const end of [-1, 1]) addBox(stationGroup, [0.6, ROOF_BASE_Y - 2.4, 22.4], [end * 45, (ROOF_BASE_Y + 2) / 2, 0], metroGlass);
      // Vaulted roof (half-cylinder arch), flattened a little, with a red line-colour accent along the eaves and ridge.
      const vault = new THREE.Mesh(stationVaultGeometry, whiteStone);
      vault.rotation.z = Math.PI / 2;
      vault.position.y = ROOF_BASE_Y;
      vault.scale.x = VAULT_RISE;
      vault.castShadow = true;
      vault.receiveShadow = true;
      stationGroup.add(vault);
      for (const side of [-1, 1]) addBox(stationGroup, [92, 0.9, 0.7], [0, ROOF_BASE_Y, side * VAULT_RADIUS], metroRed);
      addBox(stationGroup, [92, 0.3, 1.2], [0, ROOF_BASE_Y + VAULT_RADIUS * VAULT_RISE, 0], metroRed);
      // Two entrance stair blocks angling down to street level on either side.
      for (const side of [-1, 1]) {
        const run = 23;
        const drop = 18;
        const slope = Math.hypot(run, drop);
        const stair = addBox(stationGroup, [8, 2.6, slope], [0, -drop / 2, side * (11 + run / 2)], concrete);
        stair.rotation.x = side * Math.atan2(drop, run);
        addBox(stationGroup, [10, 3, 6], [0, -drop + 0.5, side * (11 + run + 2)], paleConcrete);
      }
      metroRoot.add(stationGroup);
      addLabel(point.clone().add(new THREE.Vector3(0, 42, 0)), station.label, metroRoot, true);
    }

    // Stainless-steel 6-car trainset, magenta/red Line-6 stripe, dark window band, rounded nose cabs at both ends.
    const CAR_COUNT = 6;
    const CAR_LEN = 19.8;
    const CAR_PITCH = 21;
    const CAR_W = 3;
    const buildTrain = () => {
      const train = new THREE.Group();
      train.name = "MRT Line 6 trainset";
      for (let car = 0; car < CAR_COUNT; car++) {
        const z = (car - (CAR_COUNT - 1) / 2) * CAR_PITCH;
        addBox(train, [CAR_W, 3.2, CAR_LEN], [0, 2.6, z], metroSteel);
        addBox(train, [CAR_W + 0.14, 1.1, CAR_LEN - 2.4], [0, 3.1, z], darkGlass);
        addBox(train, [CAR_W + 0.18, 0.55, CAR_LEN - 0.6], [0, 2.15, z], metroRed);
        addBox(train, [CAR_W - 0.5, 0.5, CAR_LEN - 0.4], [0, 4.35, z], metroSteel);
        addBox(train, [0.8, 0.24, CAR_LEN - 0.4], [0, 4.72, z], metroRed);
        for (const b of [-1, 1]) addBox(train, [2.4, 0.9, 3.6], [0, 0.35, z + b * 6.4], recess);
        // Nose cab detailing on the two end cars.
        if (car === 0 || car === CAR_COUNT - 1) {
          const dir = car === 0 ? -1 : 1;
          const tip = z + dir * (CAR_LEN / 2);
          const windshield = addBox(train, [CAR_W - 0.1, 2.2, 0.5], [0, 3.2, tip + dir * 0.08], darkGlass);
          windshield.rotation.x = dir * 0.42;
          addBox(train, [CAR_W - 0.2, 0.5, 0.35], [0, 1.9, tip + dir * 0.12], metroRed);
        }
      }
      bakeGroup(train);
      // The trainset group is moved every frame (metroRailUpdate); its baked
      // car meshes ride along with it, and their bounds, local to the train,
      // stay valid for frustum culling wherever it runs.
      return markMovingTransform(train);
    };

    // Ping-pong stop sequence over the projected station parameters: run up the line
    // stopping at each station, dwell at the terminus, run back down.
    const stationU = stations.map((station) => station.u);
    const stops = stationU.length >= 2 ? stationU : [0, 1];
    const stopSeq = [...stops, ...stops.slice(0, -1).reverse()];
    const CRUISE = 0.04; // arc-fraction per second
    const DWELL = 2.4; // seconds stopped at each station
    const segDur = stopSeq.map((u, i) => Math.abs(stopSeq[(i + 1) % stopSeq.length] - u) / CRUISE);
    const dirSign = stopSeq.map((u, i) => {
      const next = stopSeq[(i + 1) % stopSeq.length] - u;
      if (Math.abs(next) > 1e-6) return Math.sign(next);
      const prev = u - stopSeq[(i - 1 + stopSeq.length) % stopSeq.length];
      return Math.sign(prev) || 1;
    });
    const cycle = segDur.reduce((sum, d) => sum + d + DWELL, 0);
    const runner = (time: number, phase: number) => {
      let tp = (time + phase) % cycle;
      if (tp < 0) tp += cycle;
      let acc = 0;
      for (let i = 0; i < stopSeq.length; i++) {
        if (tp < acc + DWELL) return { u: stopSeq[i], dir: dirSign[i] };
        acc += DWELL;
        if (tp < acc + segDur[i]) {
          const f = segDur[i] > 0 ? (tp - acc) / segDur[i] : 1;
          const ease = f * f * (3 - 2 * f);
          const next = stopSeq[(i + 1) % stopSeq.length];
          return { u: stopSeq[i] + (next - stopSeq[i]) * ease, dir: dirSign[i] };
        }
        acc += segDur[i];
      }
      return { u: stopSeq[0], dir: dirSign[0] };
    };

    // Guideway, piers and stations are static: merge them to one mesh per
    // material instead of one draw call per girder segment.
    bakeGroup(metroRoot);
    for (const child of [...metroRoot.children]) {
      if (child instanceof THREE.Group && child.children.length === 0) metroRoot.remove(child);
    }

    const TRAIN_COUNT = 3;
    const trains = Array.from({ length: TRAIN_COUNT }, (_, i) => {
      const train = buildTrain();
      metroRoot.add(train);
      return { train, phase: (cycle * i) / TRAIN_COUNT };
    });
    const trainPoint = new THREE.Vector3();
    const trainTangent = new THREE.Vector3();
    const trainPerp = new THREE.Vector3();
    const trainTarget = new THREE.Vector3();
    scene.userData.metroRailUpdate = (time: number) => {
      for (const { train, phase } of trains) {
        const { u, dir } = runner(time, phase);
        const cu = Math.min(Math.max(u, 0), 1);
        metroCurve.getPointAt(cu, trainPoint);
        metroCurve.getTangentAt(cu, trainTangent);
        trainPerp.set(-trainTangent.z, 0, trainTangent.x).normalize();
        const side = dir >= 0 ? 1 : -1;
        train.position.copy(trainPoint).addScaledVector(trainPerp, side * TRACK_OFFSET);
        train.position.y = RAIL_TOP_Y;
        trainTarget.copy(train.position).addScaledVector(trainTangent, dir >= 0 ? 1 : -1);
        train.lookAt(trainTarget);
      }
    };
    // Guideway, stations and labels never move: only the trainsets do. Freezing
    // here also covers the line rebuilt from OSM track after the root froze.
    freezeStaticTransforms(metroRoot);
    root.add(metroRoot);
    return metroRoot;
  };

  const fallbackStationSpecs: MetroStationSpec[] = MRT_LINE_6_STATIONS.map((station) => {
    const world = coordinatesToWorld(station.lat, station.lon);
    return { label: station.label, x: world.x, z: world.y };
  });
  const fallbackCenterline = fallbackStationSpecs.map((station) => new THREE.Vector3(station.x, METRO_DECK_Y, station.z));
  let metroRoot = buildMetro(fallbackCenterline, fallbackStationSpecs);
  // Swap the approximate hardcoded line for true OSM track geometry once it arrives.
  scene.userData.rebuildMetro = (
    lines: MapPoint[][],
    osmStations: Array<{ id: number; name: string | null; point: MapPoint }>,
  ) => {
    const centerline = lines[0]?.map(([x, z]) => new THREE.Vector3(x, METRO_DECK_Y, z)) ?? [];
    if (centerline.length < 2) return;
    const specs = osmStations.map((station, index) => ({
      label: station.name ?? `Station ${index + 1}`,
      x: station.point[0],
      z: station.point[1],
    }));
    disposeMetroGroup(metroRoot);
    metroRoot = buildMetro(centerline, specs.length >= 2 ? specs : fallbackStationSpecs);
  };
}
