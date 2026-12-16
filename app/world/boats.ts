import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type BoatPartOptions = {
  /** 1 applies per-instance paint colour; 0 preserves the part's own vertex colour. */
  paint?: number;
  /** Per-part PBR roughness (0.12 glass, 0.28 fiberglass, 0.85 canvas/tarred wood). */
  roughness?: number;
  /** RGB night-time emissive glow (lanterns, nav lights, lit cabin windows). */
  glow?: readonly [number, number, number];
};

export type BoatKind = "nouka" | "water-taxi" | "trawler";

export type BoatSpec = {
  kind: BoatKind;
  length: number;
  beam: number;
  height: number;
  draft: number;
  palette: readonly number[];
};

// Local +Z is the bow (forward), +Y is up, and y = 0 sits at the waterline.
// Every hull stays within z in [-7, +7] at scale 1 so boat circuits in
// Hatirjheel and the Buriganga remain strictly inside their water polygons.
export const BOAT_SPECS = {
  nouka: {
    kind: "nouka",
    length: 12.6,
    beam: 2.7,
    height: 2.5,
    draft: 0.42,
    // Traditional woven/painted chhoi canopy colours seen on Dhaka waters.
    palette: [0xc94f30, 0x1f8782, 0xdba038, 0x3469a4, 0xa83642, 0x2e7a52],
  },
  "water-taxi": {
    kind: "water-taxi",
    length: 13.4,
    beam: 3.4,
    height: 3.2,
    draft: 0.48,
    // Hatirjheel water-taxi hull livery stripes (golden amber, teal, coral, cobalt).
    palette: [0xe6aa28, 0x1d8a86, 0xd45238, 0x2968a6, 0x2c8a56],
  },
  trawler: {
    kind: "trawler",
    length: 13.2,
    beam: 3.5,
    height: 4.1,
    draft: 0.55,
    // Buriganga river trawler sheer & wheelhouse liveries.
    palette: [0x267554, 0xc97f28, 0x316292, 0xb84334, 0x287878],
  },
} as const satisfies Record<BoatKind, BoatSpec>;

export type HullStation = {
  z: number;
  halfBeam: number;
  keelY: number;
  chineY: number;
  sheerY: number;
  /** Cross-section fullness (0 = sharp V, 1 = broad U bilge). */
  fullness?: number;
};

/**
 * Builds an indexed, smoothly shaded symmetric boat hull by lofting curved
 * cross-section rings along longitudinal stations (stern -> bow along +Z).
 * `colorAt` receives `(stationFraction, ringFraction)` where `ringFraction`
 * runs from 0 (keel) to 1 (gunwale sheer), returning an RGB hex tint.
 */
export function buildLoftedHullGeometry(
  stations: readonly HullStation[],
  options: {
    /** Extra vertical rings across each side from keel to gunwale (>= 3). */
    rings?: number;
    /** Flip triangle winding for a hollow interior lining. */
    invert?: boolean;
    /** Inset X/Y slightly (used for inner hull skin). */
    inset?: number;
    /** Close the stern transom if the first station has non-zero beam. */
    closeStern?: boolean;
    /** Close the bow transom if the last station has non-zero beam. */
    closeBow?: boolean;
    /** Optional per-vertex colour callback (returns hex). */
    colorAt?: (u: number, v: number) => number;
  } = {},
) {
  const rings = Math.max(3, options.rings ?? 5);
  const invert = options.invert ?? false;
  const inset = options.inset ?? 0;
  const stationCount = stations.length;
  const cols = rings * 2 + 1; // port gunwale .. keel .. starboard gunwale

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const scratch = new THREE.Color();

  for (let i = 0; i < stationCount; i++) {
    const st = stations[i];
    const u = stationCount > 1 ? i / (stationCount - 1) : 0;
    const fullness = st.fullness ?? 0.65;
    const halfBeam = Math.max(0, st.halfBeam - inset);
    const keelY = st.keelY + inset * 0.65;
    const sheerY = st.sheerY;
    const chineY = Math.max(keelY, Math.min(sheerY, st.chineY + inset * 0.25));

    // Sample half-profile from v = 0 (keel) to v = 1 (gunwale).
    const profileX: number[] = [];
    const profileY: number[] = [];
    for (let r = 0; r <= rings; r++) {
      const v = r / rings;
      if (r === 0) {
        profileX.push(0);
        profileY.push(keelY);
      } else if (v <= 0.55) {
        const t = v / 0.55;
        // Rounded bilge curve from keel to chine.
        const bx = Math.pow(t, 1 - fullness * 0.42) * 0.86;
        const by = Math.pow(t, 1.35 + fullness * 0.45);
        profileX.push(halfBeam * bx);
        profileY.push(keelY + (chineY - keelY) * by);
      } else {
        const t = (v - 0.55) / 0.45;
        // Gently flared topside from chine to gunwale sheer.
        const flare = 0.86 + 0.14 * Math.sin(t * Math.PI * 0.5);
        profileX.push(halfBeam * flare);
        profileY.push(chineY + (sheerY - chineY) * t);
      }
    }

    // Emit columns from port gunwale (-x, r = rings) -> keel (r = 0) -> starboard gunwale (+x, r = rings).
    for (let c = 0; c < cols; c++) {
      const r = Math.abs(c - rings);
      const sign = c < rings ? -1 : 1;
      const v = r / rings;
      positions.push(sign * profileX[r], profileY[r], st.z);
      uvs.push(u, v);
      if (options.colorAt) {
        scratch.setHex(options.colorAt(u, v));
        colors.push(scratch.r, scratch.g, scratch.b);
      }
    }
  }

  const indices: number[] = [];
  const pushTri = (a: number, b: number, c: number) => {
    const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
    const bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
    const cx = positions[c * 3], cy = positions[c * 3 + 1], cz = positions[c * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-10) return;
    if (invert) indices.push(a, c, b);
    else indices.push(a, b, c);
  };

  for (let i = 0; i < stationCount - 1; i++) {
    const row0 = i * cols;
    const row1 = (i + 1) * cols;
    for (let c = 0; c < cols - 1; c++) {
      // As c goes port -> keel -> starboard (+X along bottom, +Y on starboard),
      // (a -> b) goes +c, (a -> d) goes +z; cross((b-a), (d-a)) points OUTWARD
      // (down at keel, +X on starboard, -X on port)!
      const a = row0 + c;
      const b = row0 + c + 1;
      const cIdx = row1 + c + 1;
      const d = row1 + c;
      pushTri(a, b, cIdx);
      pushTri(a, cIdx, d);
    }
  }

  // Optional stern or bow transom closure (flat cap facing -Z at stern or +Z at bow).
  const capEnd = (stationIndex: number, faceForward: boolean) => {
    if (stations[stationIndex].halfBeam <= inset + 0.02) return;
    const row = stationIndex * cols;
    const centerIndex = positions.length / 3;
    const st = stations[stationIndex];
    positions.push(0, st.sheerY, st.z);
    uvs.push(faceForward ? 1 : 0, 1);
    if (options.colorAt) {
      scratch.setHex(options.colorAt(faceForward ? 1 : 0, 0.75));
      colors.push(scratch.r, scratch.g, scratch.b);
    }
    for (let c = 0; c < cols - 1; c++) {
      if (faceForward) pushTri(centerIndex, row + c, row + c + 1);
      else pushTri(centerIndex, row + c + 1, row + c);
    }
  };
  if (options.closeStern) capEnd(0, false);
  if (options.closeBow) capEnd(stationCount - 1, true);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (colors.length > 0) geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  // Compute smooth normals across shared hull vertices before any non-indexing.
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a flat or cambered deck surface spanning between symmetric left/right
 * rails along stations, facing +Y (or -Y if `flip`).
 */
export function buildLoftedDeckGeometry(
  stations: readonly { z: number; halfWidth: number; y: number; crown?: number }[],
  crossSegments = 4,
) {
  const cols = crossSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const n = stations.length;
  for (let i = 0; i < n; i++) {
    const st = stations[i];
    const crown = st.crown ?? 0;
    const u = n > 1 ? i / (n - 1) : 0;
    for (let c = 0; c <= crossSegments; c++) {
      const f = (c / crossSegments) * 2 - 1; // -1 (port) .. +1 (starboard)
      const x = st.halfWidth * f;
      const y = st.y + crown * (1 - f * f);
      positions.push(x, y, st.z);
      uvs.push(u, c / crossSegments);
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const r0 = i * cols;
    const r1 = (i + 1) * cols;
    for (let c = 0; c < crossSegments; c++) {
      // (a -> d) is +Z, (a -> b) is +X => (d-a) x (b-a) = +Y (upward).
      const a = r0 + c;
      const b = r0 + c + 1;
      const cIdx = r1 + c + 1;
      const d = r1 + c;
      const w0 = stations[i].halfWidth;
      const w1 = stations[i + 1].halfWidth;
      if (w0 > 1e-4) indices.push(a, d, b);
      if (w1 > 1e-4) indices.push(b, d, cIdx);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a curved gunwale cap / sheer rail ribbon along both sides of a hull
 * (connecting the outer sheer edge to the inner sheer edge, facing +Y).
 */
export function buildGunwaleCapGeometry(stations: readonly HullStation[], thickness: number, lift = 0.02) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const n = stations.length;

  for (const side of [-1, 1]) {
    const base = positions.length / 3;
    for (let i = 0; i < n; i++) {
      const st = stations[i];
      const u = n > 1 ? i / (n - 1) : 0;
      const outerX = side * st.halfBeam;
      const innerX = side * Math.max(0, st.halfBeam - thickness);
      const y = st.sheerY + lift;
      positions.push(outerX, y, st.z, innerX, y, st.z);
      uvs.push(u, 0, u, 1);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2;
      const b = a + 1;
      const c = a + 3;
      const d = a + 2;
      if (side === 1) {
        // outer is +X, inner is smaller X -> (b-a) is -X, (d-a) is +Z => (b-a) x (d-a) = +Y
        indices.push(a, b, c, a, c, d);
      } else {
        // outer is -X, inner is larger X -> (d-a) x (b-a) = +Y
        indices.push(a, d, c, a, c, b);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds an arched barrel-vault canopy (like a traditional Bengali nouka chhoi)
 * with curved thickness so it looks solid from both above and low angles.
 */
export function buildArchedCanopyGeometry(
  zStart: number,
  zEnd: number,
  halfSpanStart: number,
  halfSpanMid: number,
  halfSpanEnd: number,
  baseY: number,
  archRise: number,
  thickness = 0.09,
  arcSegments = 10,
  lengthSegments = 6,
) {
  const parts: THREE.BufferGeometry[] = [];
  const emitShell = (radiusOffset: number, flip: boolean) => {
    const cols = arcSegments + 1;
    const positions: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i <= lengthSegments; i++) {
      const u = i / lengthSegments;
      const z = zStart + (zEnd - zStart) * u;
      // Smooth longitudinal taper & subtle crown along the roof ridge.
      const span = u < 0.5
        ? THREE.MathUtils.lerp(halfSpanStart, halfSpanMid, Math.sin(u * Math.PI))
        : THREE.MathUtils.lerp(halfSpanEnd, halfSpanMid, Math.sin(u * Math.PI));
      const ridgeCrown = 0.14 * Math.sin(u * Math.PI);
      const rx = span + radiusOffset;
      const ry = archRise + ridgeCrown + radiusOffset;
      for (let j = 0; j <= arcSegments; j++) {
        const theta = Math.PI * (1 - j / arcSegments); // PI (-X) -> 0 (+X)
        const x = Math.cos(theta) * rx;
        const y = baseY + Math.sin(theta) * ry;
        positions.push(x, y, z);
        uvs.push(u, j / arcSegments);
      }
    }
    const indices: number[] = [];
    for (let i = 0; i < lengthSegments; i++) {
      const r0 = i * cols;
      const r1 = (i + 1) * cols;
      for (let j = 0; j < arcSegments; j++) {
        const a = r0 + j;
        const b = r0 + j + 1;
        const c = r1 + j + 1;
        const d = r1 + j;
        if (flip) indices.push(a, b, c, a, c, d);
        else indices.push(a, d, c, a, c, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    parts.push(geo.toNonIndexed());
    geo.dispose();
  };

  emitShell(0, false);
  emitShell(-thickness, true);

  // Close the front and back arch rims so the canopy has visible thickness.
  for (const [endZ, span, forward] of [[zStart, halfSpanStart, false], [zEnd, halfSpanEnd, true]] as const) {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= arcSegments; j++) {
      const theta = Math.PI * (1 - j / arcSegments);
      const ox = Math.cos(theta) * span;
      const oy = baseY + Math.sin(theta) * archRise;
      const ix = Math.cos(theta) * (span - thickness);
      const iy = baseY + Math.sin(theta) * (archRise - thickness);
      positions.push(ox, oy, endZ, ix, iy, endZ);
      uvs.push(j / arcSegments, 0, j / arcSegments, 1);
    }
    for (let j = 0; j < arcSegments; j++) {
      const a = j * 2, b = a + 1, c = a + 3, d = a + 2;
      if (forward) indices.push(a, b, c, a, c, d);
      else indices.push(a, d, c, a, c, b);
    }
    const rim = new THREE.BufferGeometry();
    rim.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    rim.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    rim.setIndex(indices);
    rim.computeVertexNormals();
    parts.push(rim.toNonIndexed());
    rim.dispose();
  }

  const merged = mergeGeometries(parts, false)!;
  for (const part of parts) part.dispose();
  return merged;
}

function createBoatPartCollector() {
  const parts: THREE.BufferGeometry[] = [];
  const scratch = new THREE.Color();

  function attachSurfaceAttributes(shape: THREE.BufferGeometry, options: BoatPartOptions) {
    const vertices = shape.getAttribute("position").count;
    const paint = new Float32Array(vertices);
    const rough = new Float32Array(vertices);
    const glow = new Float32Array(vertices * 3);
    const paintValue = options.paint ?? 0;
    const roughValue = options.roughness ?? 0.65;
    const [gr, gg, gb] = options.glow ?? [0, 0, 0];
    for (let i = 0; i < vertices; i++) {
      paint[i] = paintValue;
      rough[i] = roughValue;
      glow[i * 3] = gr;
      glow[i * 3 + 1] = gg;
      glow[i * 3 + 2] = gb;
    }
    shape.setAttribute("aPaint", new THREE.BufferAttribute(paint, 1));
    shape.setAttribute("aRoughness", new THREE.BufferAttribute(rough, 1));
    shape.setAttribute("aGlow", new THREE.BufferAttribute(glow, 3));
    if (shape.getAttribute("uv")) shape.deleteAttribute("uv");
  }

  function addVertexColored(raw: THREE.BufferGeometry, options: BoatPartOptions = {}) {
    const shape = raw.index ? raw.toNonIndexed() : raw;
    if (shape !== raw) raw.dispose();
    attachSurfaceAttributes(shape, options);
    parts.push(shape);
  }

  function add(
    raw: THREE.BufferGeometry,
    colorHex: number,
    x = 0,
    y = 0,
    z = 0,
    options: BoatPartOptions = {},
  ) {
    const shape = raw.index ? raw.toNonIndexed() : raw;
    if (shape !== raw) raw.dispose();
    const vertices = shape.getAttribute("position").count;
    scratch.setHex(colorHex);
    const colors = new Float32Array(vertices * 3);
    for (let i = 0; i < vertices; i++) scratch.toArray(colors, i * 3);
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    attachSurfaceAttributes(shape, options);
    if (x || y || z) shape.translate(x, y, z);
    parts.push(shape);
  }

  function build() {
    const geometry = mergeGeometries(parts, false)!;
    for (const part of parts) part.dispose();
    return geometry;
  }

  return { add, addVertexColored, build };
}

// Shared PBR + night-glow material for every moving Dhaka boat class:
// - `aPaint` tints canopies and hull liveries from per-instance colour.
// - `aRoughness` separates matte tarred wood & canvas from glossy fiberglass & cabin glass.
// - `aGlow` lights bow lanterns, navigation lamps, and passenger cabins after dusk.
export function createBoatMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.14,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
  });
  material.userData.nightGlowIntensity = 1.75;
  material.customProgramCacheKey = () => "dhaka-boat-pbr-v1";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `
      attribute float aPaint;
      attribute float aRoughness;
      attribute vec3 aGlow;
      varying float vBoatRoughness;
      varying vec3 vBoatGlow;
    ` + shader.vertexShader.replace("#include <color_vertex>", `
      vColor = vec4(color, 1.0);
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aPaint);
      #endif
      vBoatRoughness = aRoughness;
      vBoatGlow = aGlow;
    `);
    shader.fragmentShader = `
      varying float vBoatRoughness;
      varying vec3 vBoatGlow;
    ` + shader.fragmentShader
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(vBoatRoughness, 0.08, 1.0);
      `)
      .replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= vBoatGlow;
      `);
  };
  return material;
}

const WOOD_TAR: BoatPartOptions = { roughness: 0.9 };
const WOOD_TEAK: BoatPartOptions = { roughness: 0.72 };
const WOOD_DECK: BoatPartOptions = { roughness: 0.78 };
const CANVAS_PAINT: BoatPartOptions = { paint: 1, roughness: 0.85 };
const LIVERY_PAINT: BoatPartOptions = { paint: 1, roughness: 0.34 };
const FIBERGLASS: BoatPartOptions = { roughness: 0.28 };
const GLASS_CABIN: BoatPartOptions = { roughness: 0.12, glow: [0.58, 0.46, 0.24] };
const GLASS_WHEELHOUSE: BoatPartOptions = { roughness: 0.14, glow: [0.74, 0.56, 0.28] };
const LANTERN_GLOW: BoatPartOptions = { roughness: 0.18, glow: [1.0, 0.76, 0.34] };
const NAV_RED: BoatPartOptions = { roughness: 0.16, glow: [1.0, 0.16, 0.1] };
const NAV_GREEN: BoatPartOptions = { roughness: 0.16, glow: [0.16, 0.95, 0.35] };
const NAV_WHITE: BoatPartOptions = { roughness: 0.14, glow: [1.0, 0.95, 0.8] };
const CLOTH: BoatPartOptions = { roughness: 0.86 };

// Traditional Bengali nouka stations: graceful crescent sheer with upturned
// double-ended goloi bow & stern and rounded planked midships bilge.
export const NOUKA_HULL_STATIONS: readonly HullStation[] = [
  { z: -6.3, halfBeam: 0.02, keelY: 0.62, chineY: 0.96, sheerY: 1.32, fullness: 0.2 },
  { z: -5.3, halfBeam: 0.44, keelY: 0.05, chineY: 0.52, sheerY: 1.02, fullness: 0.38 },
  { z: -4.1, halfBeam: 0.88, keelY: -0.26, chineY: 0.22, sheerY: 0.82, fullness: 0.58 },
  { z: -2.6, halfBeam: 1.24, keelY: -0.39, chineY: 0.1, sheerY: 0.71, fullness: 0.74 },
  { z: -1.0, halfBeam: 1.35, keelY: -0.42, chineY: 0.06, sheerY: 0.68, fullness: 0.8 },
  { z: 0.8, halfBeam: 1.34, keelY: -0.42, chineY: 0.06, sheerY: 0.69, fullness: 0.8 },
  { z: 2.5, halfBeam: 1.18, keelY: -0.36, chineY: 0.12, sheerY: 0.76, fullness: 0.7 },
  { z: 4.1, halfBeam: 0.8, keelY: -0.2, chineY: 0.28, sheerY: 0.92, fullness: 0.52 },
  { z: 5.3, halfBeam: 0.38, keelY: 0.14, chineY: 0.64, sheerY: 1.16, fullness: 0.34 },
  { z: 6.3, halfBeam: 0.02, keelY: 0.74, chineY: 1.08, sheerY: 1.44, fullness: 0.2 },
];

function buildNoukaGeometry() {
  const { add, addVertexColored, build } = createBoatPartCollector();

  // Outer lofted planked hull: dark coal-tarred bottom -> warm teak upper strakes -> painted sheer accent.
  const outerHull = buildLoftedHullGeometry(NOUKA_HULL_STATIONS, {
    rings: 5,
    colorAt: (u, v) => {
      if (v < 0.42) return 0x261a14; // waterproof tarred lower strakes
      if (v < 0.82) return 0x6c4227; // oiled teak planking
      // Traditional painted prow & sheer trim stripe.
      return u < 0.14 || u > 0.86 ? 0xc88e32 : 0x9c3d28;
    },
  });
  addVertexColored(outerHull, WOOD_TEAK);

  // Hollow interior hull skin so the boat reads as a genuine open vessel from above.
  const innerHull = buildLoftedHullGeometry(NOUKA_HULL_STATIONS, {
    rings: 4,
    invert: true,
    inset: 0.09,
    colorAt: (_u, v) => (v < 0.45 ? 0x3b261a : 0x7c4e2e),
  });
  addVertexColored(innerHull, WOOD_DECK);

  // Curved timber gunwale cap following the full crescent sheer.
  add(buildGunwaleCapGeometry(NOUKA_HULL_STATIONS, 0.11, 0.01), 0x4b2b1a, 0, 0, 0, WOOD_TEAK);

  // Recessed slatted bilge floor inside the open hull.
  add(
    buildLoftedDeckGeometry([
      { z: -4.2, halfWidth: 0.46, y: 0.24 },
      { z: -2.6, halfWidth: 0.84, y: 0.16 },
      { z: 0.0, halfWidth: 0.96, y: 0.14 },
      { z: 2.5, halfWidth: 0.8, y: 0.17 },
      { z: 4.1, halfWidth: 0.42, y: 0.26 },
    ], 3),
    0x9b6b3e,
    0, 0, 0,
    WOOD_DECK,
  );

  // Raised fore and aft pataton (curved timber end decks near the upturned goloi).
  add(
    buildLoftedDeckGeometry([
      { z: 3.6, halfWidth: 0.86, y: 0.74, crown: 0.05 },
      { z: 4.8, halfWidth: 0.5, y: 0.88, crown: 0.04 },
      { z: 5.9, halfWidth: 0.12, y: 1.1, crown: 0.02 },
    ], 3),
    0x8a5932,
    0, 0, 0,
    WOOD_DECK,
  );
  add(
    buildLoftedDeckGeometry([
      { z: -5.8, halfWidth: 0.14, y: 1.0, crown: 0.02 },
      { z: -4.8, halfWidth: 0.54, y: 0.82, crown: 0.04 },
      { z: -3.5, halfWidth: 0.92, y: 0.68, crown: 0.05 },
    ], 3),
    0x8a5932,
    0, 0, 0,
    WOOD_DECK,
  );

  // Wooden cross-thwarts (seating planks) fore and aft of the canopy.
  add(new THREE.BoxGeometry(2.05, 0.09, 0.42), 0xa87645, 0, 0.62, 2.75, WOOD_DECK);
  add(new THREE.BoxGeometry(1.52, 0.09, 0.38), 0xa87645, 0, 0.7, 3.65, WOOD_DECK);
  add(new THREE.BoxGeometry(2.02, 0.09, 0.42), 0xa87645, 0, 0.62, -2.75, WOOD_DECK);

  // Signature arched chhoi (curved woven bamboo / painted canvas canopy).
  add(
    buildArchedCanopyGeometry(-2.15, 1.95, 1.18, 1.38, 1.16, 0.69, 1.48, 0.08, 10, 6),
    0xffffff,
    0, 0, 0,
    CANVAS_PAINT,
  );
  // Dark bamboo structural rib hoops arching over the chhoi for clear texture from above.
  for (const [rz, rSpan] of [[-1.9, 1.24], [-0.95, 1.37], [0.0, 1.41], [0.95, 1.37], [1.75, 1.24]] as const) {
    const hoop = new THREE.TorusGeometry(rSpan, 0.045, 5, 12, Math.PI);
    hoop.scale(1, (1.58 / rSpan), 1);
    add(hoop, 0x3b271a, 0, 0.69, rz, WOOD_TAR);
  }
  // Shaded cabin recess inside the chhoi + glowing hanging warm kerosene lantern.
  add(new THREE.BoxGeometry(1.4, 0.85, 2.6), 0x1d1714, 0, 1.05, -0.1, WOOD_TAR);
  add(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 8), 0xffe4a8, 0, 1.82, 1.72, LANTERN_GLOW);

  // Bow lantern post & warm flickering-style kerosene/LED bow light.
  add(new THREE.CylinderGeometry(0.04, 0.05, 0.65, 6), 0x4a2f1e, 0, 1.36, 5.2, WOOD_TAR);
  add(new THREE.SphereGeometry(0.12, 8, 6), 0xffe8b2, 0, 1.72, 5.2, LANTERN_GLOW);

  // Majhi (boatman) at the stern with long wooden steering oar (boitha).
  add(new THREE.CylinderGeometry(0.18, 0.23, 0.56, 7), 0x26384c, 0.18, 0.96, -4.05, CLOTH);
  add(new THREE.CylinderGeometry(0.2, 0.18, 0.56, 7), 0xe6dcc8, 0.18, 1.44, -4.02, CLOTH);
  add(new THREE.BoxGeometry(0.42, 0.16, 0.24), 0xc83a2e, 0.18, 1.62, -4.02, CLOTH); // red gamcha scarf
  add(new THREE.SphereGeometry(0.17, 8, 6), 0x8a5234, 0.18, 1.88, -3.98, { roughness: 0.78 });
  // Angled steering oar (shaft + flattened wooden blade dipping past the stern quarter).
  const oarShaft = new THREE.CylinderGeometry(0.035, 0.04, 3.6, 6);
  oarShaft.rotateX(1.08);
  oarShaft.rotateY(0.18);
  add(oarShaft, 0x9e6c3d, -0.34, 0.68, -4.95, WOOD_DECK);
  const oarBlade = new THREE.BoxGeometry(0.22, 0.04, 0.95);
  oarBlade.rotateX(1.08);
  oarBlade.rotateY(0.18);
  add(oarBlade, 0x7a4e2a, -0.52, -0.1, -6.0, WOOD_DECK);

  // Seated passenger / woven cargo basket near the bow thwart for lively scale.
  add(new THREE.CylinderGeometry(0.32, 0.26, 0.42, 8), 0xc49556, -0.35, 0.44, 2.85, WOOD_DECK);
  add(new THREE.SphereGeometry(0.24, 7, 6), 0xd86b3a, 0.34, 0.78, 2.75, CLOTH);

  return build();
}

// Sleek Hatirjheel fiberglass water-taxi stations: sharp flared V-bow widening
// to a broad stable hull with clean transom stern.
const WATER_TAXI_STATIONS: readonly HullStation[] = [
  { z: -6.2, halfBeam: 1.5, keelY: -0.42, chineY: 0.06, sheerY: 0.94, fullness: 0.88 },
  { z: -4.4, halfBeam: 1.64, keelY: -0.45, chineY: 0.04, sheerY: 0.95, fullness: 0.88 },
  { z: -2.0, halfBeam: 1.7, keelY: -0.48, chineY: 0.02, sheerY: 0.96, fullness: 0.86 },
  { z: 0.8, halfBeam: 1.68, keelY: -0.47, chineY: 0.04, sheerY: 0.98, fullness: 0.82 },
  { z: 3.0, halfBeam: 1.46, keelY: -0.42, chineY: 0.1, sheerY: 1.06, fullness: 0.68 },
  { z: 4.8, halfBeam: 0.96, keelY: -0.32, chineY: 0.22, sheerY: 1.18, fullness: 0.46 },
  { z: 6.0, halfBeam: 0.4, keelY: -0.16, chineY: 0.42, sheerY: 1.32, fullness: 0.28 },
  { z: 6.8, halfBeam: 0.02, keelY: 0.12, chineY: 0.72, sheerY: 1.42, fullness: 0.16 },
];

function buildWaterTaxiGeometry() {
  const { add, addVertexColored, build } = createBoatPartCollector();

  // Outer glossy fiberglass hull: dark antifouling bottom, clean white hull, dark rub-rail lip.
  const outerHull = buildLoftedHullGeometry(WATER_TAXI_STATIONS, {
    rings: 5,
    closeStern: true,
    colorAt: (_u, v) => {
      if (v < 0.34) return 0x1e2730;
      if (v < 0.52) return 0x2f3b44;
      if (v > 0.92) return 0x262c32;
      return 0xf1f0ea;
    },
  });
  addVertexColored(outerHull, FIBERGLASS);

  // Sweeping per-instance painted livery band along the flared hull sides.
  const liveryBand = buildLoftedHullGeometry(
    WATER_TAXI_STATIONS.map((st) => ({
      ...st,
      halfBeam: st.halfBeam + 0.02,
      keelY: st.chineY + (st.sheerY - st.chineY) * 0.28,
      chineY: st.chineY + (st.sheerY - st.chineY) * 0.55,
      sheerY: st.chineY + (st.sheerY - st.chineY) * 0.82,
    })),
    { rings: 3, colorAt: () => 0xffffff },
  );
  addVertexColored(liveryBand, LIVERY_PAINT);

  // Continuous curved deck spanning foredeck, side walkways, and aft boarding deck.
  add(
    buildLoftedDeckGeometry(
      WATER_TAXI_STATIONS.map((st) => ({
        z: st.z,
        halfWidth: Math.max(0.02, st.halfBeam - 0.05),
        y: st.sheerY - 0.06,
        crown: st.z > 3.2 ? 0.08 : 0.03,
      })),
      4,
    ),
    0xcdd2cf,
    0, 0, 0,
    { roughness: 0.65 },
  );

  // Sleek aerodynamic cabin lower skirt with curved forward nose.
  const cabinStations: HullStation[] = [
    { z: -4.2, halfBeam: 1.38, keelY: 0.9, chineY: 1.16, sheerY: 1.44, fullness: 0.9 },
    { z: 2.2, halfBeam: 1.36, keelY: 0.9, chineY: 1.16, sheerY: 1.44, fullness: 0.9 },
    { z: 3.4, halfBeam: 1.12, keelY: 0.98, chineY: 1.24, sheerY: 1.5, fullness: 0.72 },
    { z: 4.15, halfBeam: 0.56, keelY: 1.08, chineY: 1.32, sheerY: 1.52, fullness: 0.45 },
  ];
  add(buildLoftedHullGeometry(cabinStations, { rings: 3, closeStern: true, closeBow: true }), 0xf3f2ec, 0, 0, 0, FIBERGLASS);

  // Wraparound panoramic tinted passenger windows & raked windshield (glows warmly at night!).
  const glassStations: HullStation[] = [
    { z: -4.1, halfBeam: 1.34, keelY: 1.42, chineY: 1.85, sheerY: 2.24, fullness: 0.92 },
    { z: 2.0, halfBeam: 1.32, keelY: 1.42, chineY: 1.85, sheerY: 2.24, fullness: 0.92 },
    { z: 3.1, halfBeam: 1.06, keelY: 1.46, chineY: 1.88, sheerY: 2.22, fullness: 0.74 },
    { z: 3.7, halfBeam: 0.52, keelY: 1.5, chineY: 1.9, sheerY: 2.2, fullness: 0.48 },
  ];
  add(buildLoftedHullGeometry(glassStations, { rings: 3, closeStern: true, closeBow: true }), 0x182d38, 0, 0, 0, GLASS_CABIN);

  // Crisp white side window mullions so passenger bays read clearly from every distance.
  for (const mz of [-3.3, -2.0, -0.7, 0.6, 1.9]) {
    add(new THREE.BoxGeometry(2.74, 0.84, 0.14), 0xf3f2ec, 0, 1.84, mz, FIBERGLASS);
  }
  // Forward windshield center mullion (sleek raked bar flush with the curved bow glass).
  add(new THREE.BoxGeometry(0.1, 0.78, 0.14).rotateX(-0.52), 0xf3f2ec, 0, 1.84, 3.46, FIBERGLASS);

  // Gently cambered overhanging fiberglass cabin roof + painted brow stripe.
  add(
    buildLoftedDeckGeometry([
      { z: -4.35, halfWidth: 1.42, y: 2.26, crown: 0.18 },
      { z: 2.15, halfWidth: 1.4, y: 2.26, crown: 0.18 },
      { z: 3.25, halfWidth: 1.12, y: 2.24, crown: 0.14 },
      { z: 3.85, halfWidth: 0.54, y: 2.22, crown: 0.08 },
    ], 6),
    0xf5f4ee,
    0, 0, 0,
    FIBERGLASS,
  );
  // Roof fascia trim band (per-instance livery paint).
  add(new THREE.BoxGeometry(2.82, 0.14, 6.45), 0xffffff, 0, 2.25, -1.05, LIVERY_PAINT);
  // Raised roof ventilation pod & twin orange life rings on the roof/cabin sides.
  add(new THREE.BoxGeometry(1.15, 0.18, 2.2), 0xdde1df, 0, 2.47, -0.6, FIBERGLASS);
  for (const side of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.24, 0.075, 6, 12);
    ring.rotateY(Math.PI / 2);
    add(ring, 0xe85a2a, side * 1.42, 1.38, -2.8, { roughness: 0.55 });
    // Aft side safety railings along the boarding deck.
    add(new THREE.BoxGeometry(0.06, 0.06, 1.85), 0xd4dbde, side * 1.48, 1.42, -5.2, { roughness: 0.3 });
    for (const pz of [-6.05, -5.15, -4.3]) {
      add(new THREE.BoxGeometry(0.06, 0.54, 0.06), 0xd4dbde, side * 1.48, 1.15, pz, { roughness: 0.3 });
    }
    // Foredeck bow pulpit rails.
    add(new THREE.BoxGeometry(0.05, 0.42, 0.05), 0xd4dbde, side * 0.72, 1.34, 4.9, { roughness: 0.3 });
    add(new THREE.BoxGeometry(0.05, 0.05, 1.55).rotateY(side * -0.42), 0xd4dbde, side * 0.4, 1.55, 5.5, { roughness: 0.3 });
  }

  // Navigation light mast arch + port (red) / starboard (green) / masthead (white) / bow searchlight.
  add(new THREE.CylinderGeometry(0.04, 0.05, 0.62, 6), 0xd8dee0, 0, 2.68, 1.85, { roughness: 0.25 });
  add(new THREE.SphereGeometry(0.09, 7, 6), 0xfff7dc, 0, 3.0, 1.85, NAV_WHITE);
  add(new THREE.BoxGeometry(0.14, 0.14, 0.18), 0xff3b2b, -1.36, 2.34, 1.85, NAV_RED);
  add(new THREE.BoxGeometry(0.14, 0.14, 0.18), 0x2ee66b, 1.36, 2.34, 1.85, NAV_GREEN);
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 8).rotateX(Math.PI / 2), 0xfff2c6, 0, 2.38, 3.65, LANTERN_GLOW);

  // Twin outboard engine cowls hanging cleanly off the stern transom.
  for (const side of [-0.52, 0.52]) {
    add(new THREE.BoxGeometry(0.38, 0.62, 0.52), 0x262d35, side, 0.74, -6.36, { roughness: 0.38 });
    add(new THREE.BoxGeometry(0.22, 0.58, 0.28), 0x1b2026, side, 0.24, -6.32, { roughness: 0.45 });
  }

  return build();
}

// Buriganga working motorized river trawler: flared cargo bow, broad steady
// midships hold, cruiser stern, aft timber pilot wheelhouse.
const TRAWLER_STATIONS: readonly HullStation[] = [
  { z: -6.5, halfBeam: 0.62, keelY: -0.22, chineY: 0.32, sheerY: 1.06, fullness: 0.65 },
  { z: -5.4, halfBeam: 1.44, keelY: -0.46, chineY: 0.1, sheerY: 0.98, fullness: 0.84 },
  { z: -3.2, halfBeam: 1.72, keelY: -0.55, chineY: 0.02, sheerY: 0.95, fullness: 0.9 },
  { z: -0.4, halfBeam: 1.75, keelY: -0.55, chineY: 0.02, sheerY: 0.95, fullness: 0.9 },
  { z: 2.2, halfBeam: 1.66, keelY: -0.52, chineY: 0.06, sheerY: 1.02, fullness: 0.84 },
  { z: 4.2, halfBeam: 1.24, keelY: -0.4, chineY: 0.18, sheerY: 1.22, fullness: 0.62 },
  { z: 5.6, halfBeam: 0.6, keelY: -0.18, chineY: 0.44, sheerY: 1.48, fullness: 0.38 },
  { z: 6.6, halfBeam: 0.02, keelY: 0.24, chineY: 0.88, sheerY: 1.68, fullness: 0.18 },
];

function buildTrawlerGeometry() {
  const { add, addVertexColored, build } = createBoatPartCollector();

  // Rugged working hull: oxide-red antifouling waterline, dark charcoal steel/timber topsides, crisp white sheer trim.
  const outerHull = buildLoftedHullGeometry(TRAWLER_STATIONS, {
    rings: 5,
    closeStern: true,
    colorAt: (_u, v) => {
      if (v < 0.42) return 0x7a2b22; // oxide-red waterline
      if (v < 0.88) return 0x2d3740; // dark weathered hull
      return 0xe5e0d4; // crisp white sheer rail trim
    },
  });
  addVertexColored(outerHull, { roughness: 0.76 });

  // Painted sheer livery band taking per-instance colour.
  const sheerBand = buildLoftedHullGeometry(
    TRAWLER_STATIONS.map((st) => ({
      ...st,
      halfBeam: st.halfBeam + 0.03,
      keelY: st.chineY + (st.sheerY - st.chineY) * 0.36,
      chineY: st.chineY + (st.sheerY - st.chineY) * 0.62,
      sheerY: st.chineY + (st.sheerY - st.chineY) * 0.88,
    })),
    { rings: 3, colorAt: () => 0xffffff },
  );
  addVertexColored(sheerBand, LIVERY_PAINT);

  // Curved main working deck + raised coaming bulwarks.
  add(
    buildLoftedDeckGeometry(
      TRAWLER_STATIONS.map((st) => ({
        z: st.z,
        halfWidth: Math.max(0.02, st.halfBeam - 0.06),
        y: st.sheerY - 0.08,
        crown: 0.05,
      })),
      4,
    ),
    0x6a5543,
    0, 0, 0,
    WOOD_DECK,
  );
  add(buildGunwaleCapGeometry(TRAWLER_STATIONS, 0.14, 0.05), 0x3b2c22, 0, 0, 0, WOOD_TAR);

  // Forward cargo hold coaming & sculpted mound of Buriganga river sand + cargo tarp bundle.
  add(new THREE.BoxGeometry(2.58, 0.42, 4.9), 0x4a3b2e, 0, 1.06, 1.6, WOOD_DECK);
  const sandMound = new THREE.SphereGeometry(1.16, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55);
  sandMound.scale(1.0, 0.62, 1.52);
  add(sandMound, 0xc7a368, 0, 1.12, 1.12, { roughness: 0.95 });
  // Colourful tied cargo tarpaulin/crates stacked neatly ahead of the sand mound.
  add(new THREE.BoxGeometry(1.42, 0.48, 0.92), 0x2b6a8f, 0, 1.44, 3.38, { roughness: 0.84 });

  // Aft wooden/steel wheelhouse (pilot cabin) with painted lower walls & raked front windows.
  add(new THREE.BoxGeometry(2.38, 1.15, 3.25), 0xffffff, 0, 1.46, -3.2, LIVERY_PAINT);
  add(new THREE.BoxGeometry(2.44, 0.24, 3.31), 0xeae5d6, 0, 1.78, -3.2, { roughness: 0.55 });
  // Wraparound wheelhouse windows (glow warmly at dusk/night).
  add(new THREE.BoxGeometry(2.26, 0.72, 3.1), 0x182b34, 0, 2.34, -3.2, GLASS_WHEELHOUSE);
  // Corner and side mullions around the pilot house glass.
  for (const sx of [-1.14, 1.14]) {
    for (const sz of [-4.72, -3.2, -1.68]) {
      add(new THREE.BoxGeometry(0.14, 0.76, 0.14), 0xede8dc, sx, 2.34, sz, { roughness: 0.55 });
    }
  }
  // Overhanging corrugated wheelhouse roof with forward sun visor.
  add(
    buildLoftedDeckGeometry([
      { z: -5.05, halfWidth: 1.38, y: 2.74, crown: 0.16 },
      { z: -1.3, halfWidth: 1.38, y: 2.74, crown: 0.16 },
    ], 4),
    0x7c8a8d,
    0, 0, 0,
    { roughness: 0.52 },
  );
  add(new THREE.BoxGeometry(2.74, 0.1, 3.74), 0x5c686b, 0, 2.72, -3.18, { roughness: 0.58 });

  // Diesel exhaust stack behind the wheelhouse, orange life ring, and cargo mast with lantern.
  add(new THREE.CylinderGeometry(0.13, 0.16, 1.65, 8), 0x26292d, 0.65, 2.86, -5.05, { roughness: 0.68 });
  add(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 8), 0xc9422e, 0.65, 3.36, -5.05, { roughness: 0.55 });
  for (const side of [-1, 1]) {
    const buoy = new THREE.TorusGeometry(0.24, 0.075, 6, 12);
    buoy.rotateY(Math.PI / 2);
    add(buoy, 0xe85a2a, side * 1.24, 1.56, -2.5, { roughness: 0.55 });
  }
  // Forward timber mast + cross-yardarm + glowing warm masthead lantern.
  add(new THREE.CylinderGeometry(0.06, 0.09, 2.65, 7), 0x6b472b, 0, 2.48, 4.55, WOOD_DECK);
  add(new THREE.CylinderGeometry(0.04, 0.04, 1.55, 6).rotateZ(Math.PI / 2), 0x6b472b, 0, 3.18, 4.55, WOOD_DECK);
  add(new THREE.SphereGeometry(0.13, 8, 6), 0xffe8ae, 0, 3.84, 4.55, LANTERN_GLOW);
  add(new THREE.BoxGeometry(0.14, 0.14, 0.16), 0xff3b2b, -1.24, 2.76, -1.55, NAV_RED);
  add(new THREE.BoxGeometry(0.14, 0.14, 0.16), 0x2ee66b, 1.24, 2.76, -1.55, NAV_GREEN);

  return build();
}

export function createBoatGeometry(kind: BoatKind) {
  switch (kind) {
    case "nouka": return buildNoukaGeometry();
    case "water-taxi": return buildWaterTaxiGeometry();
    case "trawler": return buildTrawlerGeometry();
  }
}

/**
 * A feathered Kelvin V-wake + frothy stern wash + bow collar plane for moving
 * boats. Local +Z is forward; sits just above the water surface and dissolves
 * softly into the animated lake/river shader with zero hard triangle edges.
 */
export function createBoatWakeGeometry() {
  // Width 13m (-6.5..6.5), length 26m covering bow (+8) back to trailing wake (-18).
  const geometry = new THREE.PlaneGeometry(13, 26, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -5);
  return geometry;
}

export function createBoatWakeMaterial() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uDay: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vPhase = instanceMatrix[3][0] * 0.07 + instanceMatrix[3][2] * 0.05;
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vPhase = 0.0;
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDay;
      varying vec2 vUv;
      varying float vPhase;

      void main() {
        // Map UV to local boat space: x in [-6.5, 6.5], z in [-18, +8] (+Z = bow).
        // PlaneGeometry rotated by -PI/2 around X maps uv.y = 0 -> +Z (bow) and uv.y = 1 -> -Z (stern).
        float x = (vUv.x - 0.5) * 13.0;
        float z = mix(8.0, -18.0, vUv.y);
        float ax = abs(x);

        // Distance behind bow tip (z = 6.2).
        float aftBow = 6.2 - z;
        float bowFade = smoothstep(0.0, 2.2, aftBow) * (1.0 - smoothstep(14.0, 24.0, aftBow));

        // Curved Kelvin V-wake arms expanding cleanly at ~19.5° half-angle from the bow.
        float armCenter = 0.55 + max(0.0, aftBow) * 0.245;
        float armWidth = 0.42 + max(0.0, aftBow) * 0.065;
        float ripple = 0.68 + 0.32 * sin(aftBow * 2.1 - uTime * 4.4 + vPhase + ax * 1.4);
        float arm = exp(-pow((ax - armCenter) / armWidth, 2.0)) * bowFade * ripple;

        // Secondary trailing ripple inside the V-wedge.
        float innerArm = exp(-pow((ax - armCenter * 0.64) / (armWidth * 0.85), 2.0))
                       * bowFade * (0.55 + 0.45 * sin(aftBow * 3.0 - uTime * 5.2 + vPhase)) * 0.42;

        // Frothy turbulent prop / oar wash right behind the stern (z in [-16, -4.8]).
        float aftStern = -5.2 - z;
        float sternFade = smoothstep(0.0, 1.4, aftStern) * (1.0 - smoothstep(4.5, 12.2, aftStern));
        float washWidth = 0.85 + max(0.0, aftStern) * 0.14;
        float churn = 0.62 + 0.38 * sin(z * 2.6 + uTime * 5.8 + vPhase) * cos(x * 3.1 - uTime * 2.1);
        float wash = exp(-pow(ax / washWidth, 2.0)) * sternFade * churn * 0.72;

        // Crisp bow wave collar hugging the cutwater.
        float bowDist = length(vec2(ax * 0.9, (z - 5.6) * 0.65));
        float bowCollar = exp(-pow((bowDist - 1.15) / 0.48, 2.0)) * smoothstep(3.6, 5.8, z) * 0.55;

        // Soft edge vignette so the plane border is completely invisible.
        float edgeX = 1.0 - smoothstep(4.8, 6.4, ax);
        float edgeZ = smoothstep(-17.8, -14.5, z) * (1.0 - smoothstep(6.6, 7.9, z));
        float alpha = clamp((arm * 0.52 + innerArm + wash + bowCollar) * edgeX * edgeZ, 0.0, 0.72);
        if (alpha < 0.015) discard;

        // Sunlit pale seafoam by day, soft moonlight sheen at dusk/night.
        vec3 dayFoam = vec3(0.84, 0.92, 0.90);
        vec3 nightFoam = vec3(0.24, 0.33, 0.38);
        vec3 foamColor = mix(nightFoam, dayFoam, clamp(uDay * 1.15, 0.0, 1.0));
        gl_FragColor = vec4(foamColor, alpha * mix(0.45, 0.85, uDay));
      }
    `,
  });
  return material;
}
