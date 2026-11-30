import * as THREE from "three";
import { smoothRange } from "../../lib/math";
import { freezeStaticTransforms } from "../freeze-transforms";
import { coordinatesToWorld } from "../geo";
import { AREA_LANDMARKS } from "../landmark-data";
import { dhakaUrbanFabric } from "../urban-fabric";
import type { CityContext } from "./context";

export function addGround(city: CityContext) {
  const { scene, random } = city;
  const makeGroundTexture = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const size = canvas.width;
    // What shows between Dhaka's buildings from the air is shadowed lane,
    // worn asphalt and dust: a dark warm grey with only faint plot marks, so
    // gaps in the crust read as lanes instead of a tan tiled floor.
    context.fillStyle = "#5f5d59";
    context.fillRect(0, 0, size, size);

    // Dense urban city blocks, courtyards, and low-rise concrete/brick lots.
    const lotPalette = [
      "#66635e",
      "#615f5a",
      "#5c5a56",
      "#6a6761",
      "#585652",
      "#67605a",
      "#625a54",
    ];
    const grid = 8;
    const cell = size / grid;
    for (let row = 0; row < grid; row++) {
      for (let col = 0; col < grid; col++) {
        const bx = col * cell;
        const by = row * cell;
        // Narrow asphalt/concrete lane framing each urban block.
        context.fillStyle = (row + col) % 3 === 0 ? "#52504d" : "#585653";
        context.fillRect(bx, by, cell, cell);
        const pad = 2.5 + random() * 2;
        context.fillStyle = lotPalette[Math.floor(random() * lotPalette.length)];
        context.fillRect(bx + pad, by + pad, cell - pad * 2, cell - pad * 2);

        // Subdivide each block into tightly packed Dhaka plots, alleys, and roofs.
        const subCols = 2 + Math.floor(random() * 2);
        const subRows = 2 + Math.floor(random() * 2);
        const innerW = (cell - pad * 2) / subCols;
        const innerH = (cell - pad * 2) / subRows;
        for (let sr = 0; sr < subRows; sr++) {
          for (let sc = 0; sc < subCols; sc++) {
            const px = bx + pad + sc * innerW + 1.2;
            const py = by + pad + sr * innerH + 1.2;
            const pw = Math.max(2, innerW - 2.4);
            const ph = Math.max(2, innerH - 2.4);
            context.fillStyle = lotPalette[Math.floor(random() * lotPalette.length)];
            context.fillRect(px, py, pw, ph);
            // Subtle shadow edge along tightly packed plots.
            context.fillStyle = "rgba(42, 38, 34, 0.14)";
            context.fillRect(px + pw - 1.5, py, 1.5, ph);
            context.fillRect(px, py + ph - 1.5, pw, 1.5);
            // Occasional tiny shaded courtyard garden speck inside urban blocks.
            if (random() < 0.075 && pw > 6 && ph > 6) {
              context.fillStyle = "rgba(62, 82, 52, 0.24)";
              context.fillRect(px + 2, py + 2, Math.min(4, pw - 4), Math.min(4, ph - 4));
            }
          }
        }
      }
    }

    // Subtle dusty concrete & brick-grit speckle across the urban surface.
    for (let i = 0; i < 4200; i++) {
      const shade = 28 + Math.floor(random() * 20);
      const hue = 24 + random() * 16;
      context.fillStyle = `hsla(${hue}, 10%, ${shade}%, ${0.06 + random() * 0.08})`;
      const s = 1 + random() * 3;
      context.fillRect(random() * size, random() * size, s, s);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(136, 136);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  };

  // Beyond the districts the ground is field and wetland, not asphalt: a
  // coarse vertex tint turns the grey olive where no district claims it.
  const groundGeometry = new THREE.PlaneGeometry(34_000, 34_000, 112, 112);
  const groundPositions = groundGeometry.getAttribute("position");
  const groundTints = new Float32Array(groundPositions.count * 3);
  const groundDistricts = AREA_LANDMARKS.map((landmark) => coordinatesToWorld(landmark.lat, landmark.lon));
  for (let index = 0; index < groundPositions.count; index++) {
    // The plane is laid flat below, which maps its local +Y to world −Z.
    const x = groundPositions.getX(index);
    const z = -groundPositions.getY(index);
    let built = dhakaUrbanFabric(x, z).zoneInfluence;
    for (const district of groundDistricts) {
      built = Math.max(built, 1 - Math.hypot(x - district.x, z - district.y) / 1_800);
    }
    const fringe = 1 - smoothRange(built, 0, 0.3);
    groundTints[index * 3] = 1 + 0.04 * fringe;
    groundTints[index * 3 + 1] = 1 + 0.26 * fringe;
    groundTints[index * 3 + 2] = 1 - 0.14 * fringe;
  }
  groundGeometry.setAttribute("color", new THREE.BufferAttribute(groundTints, 3));
  const ground = new THREE.Mesh(
    groundGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xeae4da,
      vertexColors: true,
      map: makeGroundTexture(),
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: 4,
      polygonOffsetUnits: 4,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  freezeStaticTransforms(ground);
  scene.add(ground);
}
