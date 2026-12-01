import * as THREE from "three";
import type { LandmarkKit } from "../../landmarks/kit";
import type { LandmarkModuleStats } from "../landmark-data";
import { polygonShape } from "../osm-world";
import type { LandmarkToolkit } from "./toolkit";
import type { LandmarkSetup } from "./context";

export function createLandmarkModuleKit(ctx: LandmarkToolkit & Pick<LandmarkSetup, "scene">) {
  const {
    concrete, paleConcrete, agedConcrete, boardConcrete, sageConcrete, whiteStone, marble, cream, stationCream,
    oliveBuff, fadedPaint, brick, redBrick, deepBrick, brickTrim, terracotta, plazaBrick, plazaRed, tileRoof, peach,
    salmon, pink, pinkTrim, roseBeige, monumentRed, canopyBeige, glass, darkGlass, ribbonGlass, atriumGlass, skyGlass,
    archDark, recess, accent, bronze, copperDark, silverPanel, tinRoof, roofGrey, plantGrey, roofTerrace, stoneStep,
    lawn, packedEarth, water, poolTurquoise, tealArch, seatGreen, wornAsphalt, yardPaving, landmarkBark,
    landmarkCanopy, landmarkLightCanopy, landmarkKrishnachura, nightLit, scene,
  } = ctx;
  // What a landmark module (app/landmarks) builds with: the same helpers and
  // materials the branches below use, plus flat colours cached by value so
  // modules never make a material of their own.
  const moduleMaterials: LandmarkKit["materials"] = {
    concrete, paleConcrete, agedConcrete, boardConcrete, sageConcrete,
    whiteStone, marble, cream, stationCream, oliveBuff, fadedPaint,
    brick, redBrick, deepBrick, brickTrim, terracotta, plazaBrick, plazaRed, tileRoof,
    peach, salmon, pink, pinkTrim, roseBeige, monumentRed, canopyBeige,
    glass, darkGlass, ribbonGlass, atriumGlass, skyGlass, archDark, recess,
    accent, bronze, copperDark, silverPanel, tinRoof, roofGrey, plantGrey, roofTerrace, stoneStep,
    lawn, packedEarth, water, poolTurquoise, tealArch, seatGreen,
    wornAsphalt, yardPaving,
    bark: landmarkBark, canopy: landmarkCanopy, lightCanopy: landmarkLightCanopy, krishnachura: landmarkKrishnachura,
  };
  const moduleColours = new Map<string, THREE.MeshStandardMaterial>();
  const moduleMaterial: LandmarkKit["material"] = (color, options = {}) => {
    const roughness = options.roughness ?? 0.85;
    const metalness = options.metalness ?? 0;
    const key = `${color}:${roughness}:${metalness}`;
    let material = moduleColours.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      moduleColours.set(key, material);
    }
    return material;
  };
  const moduleLitMaterial: LandmarkKit["litMaterial"] = (color, strength = 0.5, tint = 0xffc27a) => {
    const key = `lit:${color}:${strength}:${tint}`;
    let material = moduleColours.get(key);
    if (!material) {
      material = nightLit(new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 }), strength, tint);
      moduleColours.set(key, material);
    }
    return material;
  };
  const addMesh: LandmarkKit["addMesh"] = (parent, geometry, material, position = [0, 0, 0], rotationY = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.rotation.y = rotationY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const addPrism: LandmarkKit["addPrism"] = (parent, points, y, height, material) => {
    const geometry = new THREE.ExtrudeGeometry(polygonShape(points), { depth: height, bevelEnabled: false, curveSegments: 1 });
    geometry.rotateX(-Math.PI / 2);
    return addMesh(parent, geometry, material, [0, y, 0]);
  };
  const landmarkModuleStats: Record<string, LandmarkModuleStats> = {};
  scene.userData.landmarkModuleStats = landmarkModuleStats;
  // A module that throws or overruns its triangle budget must not take the
  // rest of the city down with it. It is only logged (an uncaught error would
  // raise the dev overlay over everyone's view) and kept in the diagnostics:
  // `__birdFlightDiagnostics().landmarkModules[key]`.
  const reportLandmarkModule = (message: string) => console.error(message);
  return {
    moduleMaterials, moduleMaterial, moduleLitMaterial, addMesh, addPrism, landmarkModuleStats, reportLandmarkModule,
  };
}

export type LandmarkModuleKit = ReturnType<typeof createLandmarkModuleKit>;
