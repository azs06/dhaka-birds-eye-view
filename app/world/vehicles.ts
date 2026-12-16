import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type VehicleKind = "car" | "van" | "bus" | "truck" | "cng" | "rickshaw";

export type VehicleSpec = {
  kind: VehicleKind;
  length: number;
  width: number;
  height: number;
  cabinHeight: number;
  palette: readonly number[];
};

// Dimensions in metres. Local +X is the front of the vehicle, -Y rests the
// wheels/tires flush at -height / 2, and all parts stay inside the footprint.
export const VEHICLE_SPECS = {
  car: {
    kind: "car",
    length: 6.2,
    width: 3,
    height: 1.55,
    cabinHeight: 1.15,
    palette: [0xeae7de, 0xb8bec2, 0xd8c392, 0x304a63, 0x7c2d31, 0x3b5848, 0x3d434a, 0xdca834, 0x4b6a7a],
  },
  van: {
    kind: "van",
    length: 7,
    width: 3,
    height: 1.6,
    cabinHeight: 1.8,
    palette: [0xebe8df, 0xc4c7c4, 0x4f6d7a, 0xcab993, 0x3b4856, 0x45604f, 0xd6d1c4],
  },
  bus: {
    kind: "bus",
    length: 11.5,
    width: 3,
    height: 1.8,
    cabinHeight: 2,
    palette: [0xc93b36, 0x267953, 0x2d6d99, 0xd47d2a, 0x2f7f78, 0xa83844, 0x3a6a44],
  },
  truck: {
    kind: "truck",
    length: 9,
    width: 3,
    height: 1.65,
    cabinHeight: 1.95,
    palette: [0xc74036, 0x256d8c, 0x2b7552, 0xc98a26, 0x8f3448, 0x355c7d],
  },
  cng: {
    kind: "cng",
    length: 3.8,
    width: 2,
    height: 2,
    cabinHeight: 0.75,
    // Dhaka's iconic green CNG auto-rickshaws, with subtle paint wear variety.
    palette: [0x1c8b4e, 0x187b47, 0x229954, 0x1e8449, 0x167342],
  },
  rickshaw: {
    kind: "rickshaw",
    length: 4,
    width: 2,
    height: 2.2,
    cabinHeight: 0.95,
    palette: [0xec2841, 0xd4225b, 0x1d7a5f, 0x1e66a8, 0xe07a1f, 0x9b2c6f],
  },
} as const satisfies Record<VehicleKind, VehicleSpec>;

export type PartOptions = {
  /** 1 applies per-instance paint colour; 0 preserves the part's own vertex colour. */
  paint?: number;
  /** Per-part PBR roughness (0.12 glass, 0.36 paint, 0.88 tires/canvas). */
  roughness?: number;
  /** RGB night-time emissive glow (headlights, taillights, lit bus cabins). */
  glow?: readonly [number, number, number];
};

export function createVehiclePartCollector() {
  const parts: THREE.BufferGeometry[] = [];
  const scratch = new THREE.Color();

  function add(
    raw: THREE.BufferGeometry,
    colorHex: number,
    x = 0,
    y = 0,
    z = 0,
    options: PartOptions = {},
  ) {
    const shape = raw.index ? raw.toNonIndexed() : raw;
    if (shape !== raw) raw.dispose();
    const vertices = shape.getAttribute("position").count;
    scratch.setHex(colorHex);
    const colors = new Float32Array(vertices * 3);
    const paint = new Float32Array(vertices);
    const rough = new Float32Array(vertices);
    const glow = new Float32Array(vertices * 3);
    const paintValue = options.paint ?? 0;
    const roughValue = options.roughness ?? 0.55;
    const [gr, gg, gb] = options.glow ?? [0, 0, 0];
    for (let i = 0; i < vertices; i++) {
      scratch.toArray(colors, i * 3);
      paint[i] = paintValue;
      rough[i] = roughValue;
      glow[i * 3] = gr;
      glow[i * 3 + 1] = gg;
      glow[i * 3 + 2] = gb;
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    shape.setAttribute("aPaint", new THREE.BufferAttribute(paint, 1));
    shape.setAttribute("aRoughness", new THREE.BufferAttribute(rough, 1));
    shape.setAttribute("aGlow", new THREE.BufferAttribute(glow, 3));
    // Strip unused UVs so every part has the exact same attribute layout for mergeGeometries.
    if (shape.getAttribute("uv")) shape.deleteAttribute("uv");
    if (x || y || z) shape.translate(x, y, z);
    parts.push(shape);
  }

  function addExtrudedProfile(
    points: ReadonlyArray<readonly [number, number]>,
    width: number,
    colorHex: number,
    options: PartOptions = {},
    zOffset = 0,
  ) {
    const shape = new THREE.Shape();
    points.forEach(([px, py], index) => {
      if (index === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    });
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: false,
      curveSegments: 1,
    });
    geometry.translate(0, 0, -width / 2 + zOffset);
    add(geometry, colorHex, 0, 0, 0, options);
  }

  function addWheelPair(x: number, y: number, halfTrack: number, radius: number, width: number, hubRatio = 0.58) {
    for (const side of [-1, 1]) {
      add(
        new THREE.CylinderGeometry(radius, radius, width, 12).rotateX(Math.PI / 2),
        0x1d1f24,
        x, y, side * halfTrack,
        { roughness: 0.92 },
      );
      add(
        new THREE.CylinderGeometry(radius * hubRatio, radius * hubRatio, width + 0.03, 10).rotateX(Math.PI / 2),
        0xa8b0b6,
        x, y, side * halfTrack,
        { roughness: 0.32 },
      );
    }
  }

  function build() {
    const geometry = mergeGeometries(parts, false)!;
    for (const part of parts) part.dispose();
    return geometry;
  }

  return { add, addExtrudedProfile, addWheelPair, build };
}

// One shared PBR material for every vehicle class:
// - Painted body panels multiply by per-instance colour (`aPaint = 1`), while
//   glass, wheels, bumpers, liveries and lamps keep their true colours.
// - Per-part roughness separates glossy glass/paint from matte rubber/canvas.
// - Night glow (`aGlow`) scales with `emissiveIntensity` driven by weather-vfx.
export function createVehicleMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.16,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
  });
  material.userData.nightGlowIntensity = 1.65;
  material.customProgramCacheKey = () => "dhaka-vehicle-pbr-v1";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `
      attribute float aPaint;
      attribute float aRoughness;
      attribute vec3 aGlow;
      varying float vVehicleRoughness;
      varying vec3 vVehicleGlow;
    ` + shader.vertexShader.replace("#include <color_vertex>", `
      vColor = vec4(color, 1.0);
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aPaint);
      #endif
      vVehicleRoughness = aRoughness;
      vVehicleGlow = aGlow;
    `);
    shader.fragmentShader = `
      varying float vVehicleRoughness;
      varying vec3 vVehicleGlow;
    ` + shader.fragmentShader
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(vVehicleRoughness, 0.08, 1.0);
      `)
      .replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= vVehicleGlow;
      `);
  };
  return material;
}

const PAINT: PartOptions = { paint: 1, roughness: 0.34 };
const PAINT_ROOF: PartOptions = { paint: 1, roughness: 0.3 };
const GLASS: PartOptions = { roughness: 0.12 };
const TRIM: PartOptions = { roughness: 0.86 };
const CHROME: PartOptions = { roughness: 0.22 };
const HEADLIGHT: PartOptions = { roughness: 0.1, glow: [1, 0.92, 0.65] };
const TAILLIGHT: PartOptions = { roughness: 0.16, glow: [1, 0.12, 0.06] };
const CABIN_GLASS: PartOptions = { roughness: 0.14, glow: [0.42, 0.35, 0.18] };

function buildCarGeometry() {
  const { add, addExtrudedProfile, addWheelPair, build } = createVehiclePartCollector();
  const base = -VEHICLE_SPECS.car.height / 2; // -0.775
  const wheelR = 0.42;

  // Ground-contact shadow skirt & dark chassis underbody.
  add(new THREE.BoxGeometry(5.3, 0.14, 2.38), 0x16181c, 0, base + 0.12, 0, TRIM);
  addWheelPair(-1.82, base + wheelR, 1.24, wheelR, 0.32);
  addWheelPair(1.86, base + wheelR, 1.24, wheelR, 0.32);

  // Sculpted lower body profile: sloped hood, flat beltline, short trunk deck.
  addExtrudedProfile([
    [-2.96, base + 0.24],
    [2.96, base + 0.24],
    [3.0, base + 0.66],
    [2.76, base + 0.9],
    [1.24, base + 1.02],
    [-2.74, base + 1.02],
    [-2.98, base + 0.88],
  ], 2.74, 0xffffff, PAINT);

  // Tapered greenhouse glass (sloped windshield + rear window).
  addExtrudedProfile([
    [-2.08, base + 0.98],
    [1.36, base + 0.98],
    [0.64, base + 1.84],
    [-1.28, base + 1.84],
  ], 2.34, 0x1c313b, GLASS);

  // Painted roof panel and subtle A/B/C pillars over the greenhouse.
  add(new THREE.BoxGeometry(1.94, 0.1, 2.38), 0xffffff, -0.32, base + 1.84, 0, PAINT_ROOF);
  add(new THREE.BoxGeometry(0.18, 0.82, 2.4), 0xf0f0f0, -0.26, base + 1.4, 0, PAINT);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.2, 0.16, 0.28), 0xf0f0f0, 0.88, base + 1.08, side * 1.34, PAINT);
  }

  // Front grille, bumpers, headlights and taillights.
  add(new THREE.BoxGeometry(0.18, 0.28, 2.78), 0x25282e, 2.98, base + 0.38, 0, TRIM);
  add(new THREE.BoxGeometry(0.18, 0.3, 2.78), 0x25282e, -2.98, base + 0.4, 0, TRIM);
  add(new THREE.BoxGeometry(0.1, 0.26, 1.18), 0x181b20, 2.98, base + 0.66, 0, TRIM);
  add(new THREE.BoxGeometry(0.12, 0.06, 1.04), 0xc8cfd4, 3.0, base + 0.68, 0, CHROME);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 0.2, 0.48), 0xfff5d6, 2.97, base + 0.72, side * 0.98, HEADLIGHT);
    add(new THREE.BoxGeometry(0.14, 0.2, 0.52), 0xc92228, -2.97, base + 0.76, side * 0.98, TAILLIGHT);
  }
  add(new THREE.BoxGeometry(0.08, 0.14, 0.5), 0xe6e4dc, -3.02, base + 0.56, 0, { roughness: 0.45 });

  return build();
}

function buildVanGeometry() {
  const { add, addExtrudedProfile, addWheelPair, build } = createVehiclePartCollector();
  const base = -VEHICLE_SPECS.van.height / 2; // -0.8
  const wheelR = 0.45;

  add(new THREE.BoxGeometry(6.1, 0.16, 2.4), 0x16181c, 0, base + 0.12, 0, TRIM);
  addWheelPair(-2.12, base + wheelR, 1.24, wheelR, 0.34);
  addWheelPair(2.14, base + wheelR, 1.24, wheelR, 0.34);

  // Cab-over microbus lower hull with short sloped front nose.
  addExtrudedProfile([
    [-3.38, base + 0.26],
    [3.38, base + 0.26],
    [3.44, base + 0.92],
    [3.18, base + 1.22],
    [-3.38, base + 1.22],
  ], 2.78, 0xffffff, PAINT);

  // Wraparound tinted greenhouse with warm interior glow at night.
  addExtrudedProfile([
    [-3.32, base + 1.2],
    [3.16, base + 1.2],
    [2.64, base + 2.26],
    [-3.22, base + 2.26],
  ], 2.56, 0x1d323d, { roughness: 0.12, glow: [0.16, 0.14, 0.08] });

  // Roof cap, side pillars, and white roof AC unit.
  add(new THREE.BoxGeometry(5.96, 0.14, 2.66), 0xffffff, -0.28, base + 2.28, 0, PAINT_ROOF);
  for (const x of [-2.4, -0.7, 1.0, 2.48]) {
    add(new THREE.BoxGeometry(0.18, 1.06, 2.62), 0xf2f2f2, x, base + 1.72, 0, PAINT);
  }
  add(new THREE.BoxGeometry(1.4, 0.2, 1.28), 0xe6e4dc, -0.35, base + 2.42, 0, { roughness: 0.55 });

  // Bumpers, grille, side mirrors, headlights and vertical taillights.
  add(new THREE.BoxGeometry(0.18, 0.32, 2.82), 0x26292f, 3.4, base + 0.42, 0, TRIM);
  add(new THREE.BoxGeometry(0.18, 0.32, 2.82), 0x26292f, -3.4, base + 0.42, 0, TRIM);
  add(new THREE.BoxGeometry(0.1, 0.34, 1.38), 0x191d22, 3.42, base + 0.84, 0, TRIM);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 0.24, 0.44), 0xfff5d6, 3.4, base + 0.84, side * 1.04, HEADLIGHT);
    add(new THREE.BoxGeometry(0.14, 0.52, 0.26), 0xc92228, -3.4, base + 0.96, side * 1.18, TAILLIGHT);
    add(new THREE.BoxGeometry(0.18, 0.24, 0.22), 0x25282e, 2.95, base + 1.32, side * 1.38, TRIM);
  }

  return build();
}

function buildBusGeometry() {
  const { add, addExtrudedProfile, addWheelPair, build } = createVehiclePartCollector();
  const base = -VEHICLE_SPECS.bus.height / 2; // -0.9
  const wheelR = 0.52;

  // Heavy chassis skirt and two wide axles.
  add(new THREE.BoxGeometry(10.6, 0.22, 2.46), 0x17191d, 0, base + 0.16, 0, TRIM);
  addWheelPair(-3.45, base + wheelR, 1.24, wheelR, 0.38, 0.54);
  addWheelPair(3.35, base + wheelR, 1.24, wheelR, 0.38, 0.54);

  // Lower painted body hull with gently angled front fascia.
  addExtrudedProfile([
    [-5.62, base + 0.34],
    [5.64, base + 0.34],
    [5.7, base + 1.44],
    [-5.64, base + 1.44],
  ], 2.88, 0xffffff, PAINT);

  // Crisp cream/white beltline stripe so city buses pop from above and side-on.
  add(new THREE.BoxGeometry(11.34, 0.24, 2.92), 0xf2eee3, 0, base + 1.32, 0, { roughness: 0.42 });

  // Panoramic dark window band with warm cabin illumination at night.
  addExtrudedProfile([
    [-5.58, base + 1.44],
    [5.68, base + 1.44],
    [5.46, base + 2.82],
    [-5.56, base + 2.82],
  ], 2.74, 0x1a2d37, CABIN_GLASS);

  // Window pillars and rear engine corner caps.
  for (const x of [-4.95, -3.5, -2.05, -0.6, 0.85, 2.3, 3.75, 5.1]) {
    add(new THREE.BoxGeometry(0.2, 1.4, 2.8), 0xebe8df, x, base + 2.13, 0, { roughness: 0.42 });
  }
  // Cream upper roof fascia, crown, and twin AC pods.
  add(new THREE.BoxGeometry(11.12, 0.32, 2.86), 0xf0ece0, -0.06, base + 2.96, 0, { roughness: 0.48 });
  add(new THREE.BoxGeometry(10.6, 0.12, 2.52), 0xe4e0d4, -0.06, base + 3.16, 0, { roughness: 0.55 });
  for (const x of [-2.4, 1.6]) {
    add(new THREE.BoxGeometry(2.1, 0.28, 1.56), 0xdad7cd, x, base + 3.32, 0, { roughness: 0.62 });
  }

  // Glowing amber route destination sign above the front windshield.
  add(new THREE.BoxGeometry(0.12, 0.28, 1.85), 0xf5b942, 5.52, base + 2.92, 0, {
    roughness: 0.2,
    glow: [0.95, 0.72, 0.24],
  });

  // Heavy bumpers, front grille, headlights and rear tail clusters.
  add(new THREE.BoxGeometry(0.22, 0.38, 2.92), 0x26292f, 5.64, base + 0.48, 0, TRIM);
  add(new THREE.BoxGeometry(0.22, 0.38, 2.92), 0x26292f, -5.64, base + 0.48, 0, TRIM);
  add(new THREE.BoxGeometry(0.1, 0.46, 1.5), 0x1b1f25, 5.68, base + 0.92, 0, TRIM);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 0.24, 0.46), 0xfff5d6, 5.66, base + 0.9, side * 1.08, HEADLIGHT);
    add(new THREE.BoxGeometry(0.14, 0.62, 0.3), 0xc92228, -5.65, base + 1.04, side * 1.18, TAILLIGHT);
  }

  return build();
}

function buildTruckGeometry() {
  const { add, addExtrudedProfile, addWheelPair, build } = createVehiclePartCollector();
  const base = -VEHICLE_SPECS.truck.height / 2; // -0.825
  const wheelR = 0.5;

  // Exposed dark steel chassis rails, side fuel drum, and wheels.
  add(new THREE.BoxGeometry(8.3, 0.28, 2.0), 0x1e2126, 0, base + 0.48, 0, TRIM);
  add(new THREE.CylinderGeometry(0.24, 0.24, 1.2, 8).rotateZ(Math.PI / 2), 0x3b4248, 0.75, base + 0.48, 1.12, TRIM);
  addWheelPair(-2.45, base + wheelR, 1.24, wheelR, 0.38, 0.52);
  addWheelPair(2.65, base + wheelR, 1.24, wheelR, 0.38, 0.52);

  // Forward Dhaka truck cab (bold painted body + decorative marigold visor).
  addExtrudedProfile([
    [1.65, base + 0.48],
    [4.34, base + 0.48],
    [4.42, base + 1.46],
    [4.12, base + 2.48],
    [1.65, base + 2.48],
  ], 2.74, 0xffffff, PAINT);
  // Wide cab windshield and side windows.
  add(new THREE.BoxGeometry(0.16, 0.86, 2.34), 0x1a2e38, 4.24, base + 1.94, 0, GLASS);
  add(new THREE.BoxGeometry(1.75, 0.82, 2.78), 0x1a2e38, 2.95, base + 1.94, 0, GLASS);
  // Roof crown & sun visor above windshield.
  add(new THREE.BoxGeometry(2.55, 0.24, 2.78), 0xf6c232, 2.92, base + 2.58, 0, { roughness: 0.4 });
  add(new THREE.BoxGeometry(0.46, 0.14, 2.72), 0xf6c232, 4.24, base + 2.48, 0, { roughness: 0.4 });

  // Separate cargo bed with colourful Dhaka sideboards and arched canvas tarp.
  add(new THREE.BoxGeometry(5.8, 0.24, 2.86), 0x3f332b, -1.5, base + 0.72, 0, TRIM);
  add(new THREE.BoxGeometry(5.76, 1.15, 2.84), 0xffffff, -1.5, base + 1.4, 0, PAINT);
  // Bright painted Dhaka truck-art trim stripes along the cargo box.
  add(new THREE.BoxGeometry(5.8, 0.24, 2.88), 0xf6c232, -1.5, base + 1.06, 0, { roughness: 0.45 });
  add(new THREE.BoxGeometry(5.8, 0.2, 2.88), 0x188864, -1.5, base + 1.82, 0, { roughness: 0.45 });
  // Arched weathered canvas tarpaulin roof over the cargo bay.
  add(
    new THREE.CylinderGeometry(1.42, 1.42, 5.7, 10, 1, false, 0, Math.PI)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.78, 1),
    0x7e8a7d,
    -1.5, base + 1.96, 0,
    { roughness: 0.88 },
  );
  // Canvas rib hoops for clear aerial structure.
  for (const x of [-3.6, -2.2, -0.8, 0.6]) {
    add(
      new THREE.CylinderGeometry(1.45, 1.45, 0.12, 10, 1, false, 0, Math.PI)
        .rotateZ(Math.PI / 2)
        .scale(1, 0.78, 1),
      0x5d675c,
      x, base + 1.96, 0,
      { roughness: 0.9 },
    );
  }

  // Front grille, heavy chrome bumper, headlights and rear taillights.
  add(new THREE.BoxGeometry(0.24, 0.34, 2.86), 0xb8c0c6, 4.36, base + 0.6, 0, CHROME);
  add(new THREE.BoxGeometry(0.12, 0.52, 1.42), 0x1b1e23, 4.4, base + 1.06, 0, TRIM);
  add(new THREE.BoxGeometry(0.22, 0.28, 2.82), 0x26292f, -4.38, base + 0.66, 0, TRIM);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 0.24, 0.42), 0xfff5d6, 4.38, base + 1.02, side * 1.04, HEADLIGHT);
    add(new THREE.BoxGeometry(0.14, 0.24, 0.46), 0xc92228, -4.4, base + 0.78, side * 1.08, TAILLIGHT);
  }

  return build();
}

function buildCngGeometry() {
  const { add, addExtrudedProfile, addWheelPair, build } = createVehiclePartCollector();
  const base = -VEHICLE_SPECS.cng.height / 2; // -1.0
  const wheelR = 0.32;

  // Compact shadow base and 3 wheels (single front wheel + twin rear wheels).
  add(new THREE.BoxGeometry(3.0, 0.12, 1.56), 0x16181c, -0.05, base + 0.1, 0, TRIM);
  addWheelPair(-1.12, base + wheelR, 0.78, wheelR, 0.24, 0.52);
  add(
    new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 10).rotateX(Math.PI / 2),
    0x1d1f24,
    1.34, base + wheelR, 0,
    { roughness: 0.92 },
  );
  add(
    new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, 0.27, 8).rotateX(Math.PI / 2),
    0xa8b0b6,
    1.34, base + wheelR, 0,
    { roughness: 0.32 },
  );

  // Iconic green Dhaka CNG auto-rickshaw lower body and curved nose fairing.
  addExtrudedProfile([
    [-1.78, base + 0.28],
    [1.46, base + 0.28],
    [1.76, base + 0.62],
    [1.66, base + 1.24],
    [0.74, base + 1.24],
    [0.74, base + 0.84],
    [-1.78, base + 0.84],
  ], 1.78, 0xffffff, PAINT);
  // Rear engine cowl and curved front mudguard.
  add(new THREE.BoxGeometry(0.92, 0.76, 1.78), 0xffffff, -1.32, base + 1.18, 0, PAINT);
  add(new THREE.BoxGeometry(0.54, 0.24, 0.44), 0xffffff, 1.48, base + 0.64, 0, PAINT);
  // Yellow Dhaka CNG registration band along the lower waist.
  add(new THREE.BoxGeometry(3.26, 0.14, 1.82), 0xf6c636, -0.1, base + 0.68, 0, { roughness: 0.45 });

  // Windshield frame and clear glass.
  add(new THREE.BoxGeometry(0.14, 0.84, 1.66), 0x1c313b, 1.38, base + 1.64, 0, GLASS);
  add(new THREE.BoxGeometry(0.18, 0.12, 1.78), 0xffffff, 1.4, base + 2.08, 0, PAINT);
  // Open passenger side cage bars & interior bench.
  add(new THREE.BoxGeometry(1.1, 0.42, 1.5), 0x262930, -0.68, base + 0.94, 0, TRIM);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.1, 1.24, 0.1), 0x2b3238, 0.44, base + 1.44, side * 0.84, TRIM);
    add(new THREE.BoxGeometry(0.1, 1.24, 0.1), 0x2b3238, -0.82, base + 1.44, side * 0.84, TRIM);
    add(new THREE.BoxGeometry(1.9, 0.08, 0.08), 0x2b3238, -0.18, base + 1.24, side * 0.86, TRIM);
  }

  // Matte black/charcoal arched soft-top canvas roof (signature aerial silhouette).
  add(
    new THREE.CylinderGeometry(0.92, 0.92, 2.98, 10, 1, false, 0, Math.PI)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.46, 1),
    0x23272c,
    -0.14, base + 2.02, 0,
    { roughness: 0.9 },
  );

  // Single central front headlamp & dual rear taillights.
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 10).rotateZ(Math.PI / 2), 0xfff5d6, 1.76, base + 0.96, 0, HEADLIGHT);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.12, 0.22, 0.26), 0xc92228, -1.8, base + 0.92, side * 0.64, TAILLIGHT);
  }

  return build();
}

export function createVehicleGeometry(kind: Exclude<VehicleKind, "rickshaw">) {
  switch (kind) {
    case "car": return buildCarGeometry();
    case "van": return buildVanGeometry();
    case "bus": return buildBusGeometry();
    case "truck": return buildTruckGeometry();
    case "cng": return buildCngGeometry();
  }
}
