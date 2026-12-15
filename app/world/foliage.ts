import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seededRandom } from "../lib/math";
import { HORIZON_MASS_ANCHOR, HORIZON_MASS_INNER_RADIUS } from "./night-windows";

// Living foliage. Every tree crown, trunk, bush and palm in the world is drawn
// with a handful of shared materials, so wind and leaf shading are added in
// their shaders: no extra triangles, textures or per-frame matrix uploads,
// and no extra draw calls in the streamed city. (Baked landmarks do gain a
// few meshes each, one per swaying material.) Instanced trees carry their root (ground point and height) per
// instance, so a crown's lumps and its trunk bend together from the ground
// up as one tree. The sway is applied after the world position is taken, so
// cached shadows and shadow reception keep the rest pose.
//
// FOLIAGE_WIND: xy is the unit downwind direction on the ground plane, z the
// steady sway and w the extra gust sway, both in metres at the top of a
// 10 m tree (taller trees move more, shrubs barely at all).
export const FOLIAGE_WIND = { value: new THREE.Vector4(0, 1, 0, 0) };
// What the live weather asks for; the frame loop eases FOLIAGE_WIND toward it.
export const FOLIAGE_WIND_TARGET = new THREE.Vector4(0, 1, 0.5, 0.4);
export const FOLIAGE_TIME = { value: 0 };
// Sway and leaf detail fade out with distance from the bird so far canopy
// does not shimmer in the isometric and high bird's-eye views.
export const FOLIAGE_FOCUS = { value: new THREE.Vector2(0, 0) };
// xyz: unit direction toward the sun; w: direct-sun strength for leaf glow.
export const FOLIAGE_SUN = { value: new THREE.Vector4(0, 1, 0, 0) };
// Phones drop the leaf-clump breakup and the leaf rustle.
export let foliageLite = false;
export function setFoliageLite(lite: boolean) {
  foliageLite = lite;
}

/**
 * A low far-canopy blob: a welded icosahedron (smooth instead of faceted)
 * with a fixed lumpy radial warp, for the distant and load-time canopies.
 */
export function createFoliageCrownGeometry(detail: 0 | 1 = 1) {
  const source = new THREE.IcosahedronGeometry(1, detail);
  source.deleteAttribute("normal");
  source.deleteAttribute("uv");
  const geometry = mergeVertices(source);
  source.dispose();
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    vertex.fromBufferAttribute(position, index).normalize();
    // A deterministic function of direction, so welded vertices stay welded.
    const lobes = Math.sin(vertex.x * 3.1 + 1.7) * Math.sin(vertex.y * 2.7 + 0.4) * Math.sin(vertex.z * 3.4 + 2.2);
    const ripple = Math.sin(vertex.x * 7.3 + vertex.z * 5.9 + vertex.y * 4.1);
    vertex.multiplyScalar(1 + lobes * 0.2 + ripple * 0.045);
    position.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  // Neutral leaf data (fully open, mid tint), so a material that reads leaf
  // data from `uv` draws these the same as one that does not.
  const uv = new Float32Array(position.count * 2);
  for (let index = 0; index < uv.length; index += 2) {
    uv[index] = 1;
    uv[index + 1] = 0.5;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * The near crown: four smooth leaf lumps clustered into one roughly unit
 * sphere, 80 triangles like the single blob it replaces. Normals are bent
 * toward the cluster centre, so the crown shades as one soft mass with
 * bumps rather than as four balls. `uv` carries leaf data for the shader:
 * x is openness (0 deep in the gaps between lumps, 1 on the outside) and y
 * a per-lump tint, so each lump reads as its own clump of leaves.
 */
export function createFoliageClusterGeometry() {
  const lumps: [number, number, number, number, number][] = [
    // x, y, z, radius, tint
    [0.02, 0.3, -0.03, 0.64, 0.7],
    [0.5, -0.06, 0.14, 0.58, 0.35],
    [-0.36, -0.04, 0.4, 0.56, 0.55],
    [-0.2, -0.12, -0.5, 0.6, 0.2],
  ];
  const centre = new THREE.Vector3(0, 0.04, 0);
  const vertex = new THREE.Vector3();
  const lumpNormal = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const parts = lumps.map(([x, y, z, radius, tint], lumpIndex) => {
    const source = new THREE.IcosahedronGeometry(1, 0);
    source.deleteAttribute("normal");
    source.deleteAttribute("uv");
    const lump = mergeVertices(source);
    source.dispose();
    // Turn each lump differently so their facets never line up.
    lump.rotateX(lumpIndex * 1.13 + 0.3);
    lump.rotateY(lumpIndex * 2.29 + 0.7);
    const position = lump.getAttribute("position") as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index++) {
      vertex.fromBufferAttribute(position, index);
      vertex.multiplyScalar(radius * (1 + Math.sin(vertex.x * 5.1 + vertex.y * 3.7 + lumpIndex) * 0.07));
      position.setXYZ(index, vertex.x + x, vertex.y + y, vertex.z + z);
    }
    lump.computeVertexNormals();
    const normal = lump.getAttribute("normal") as THREE.BufferAttribute;
    const uv = new Float32Array(position.count * 2);
    for (let index = 0; index < position.count; index++) {
      vertex.fromBufferAttribute(position, index);
      lumpNormal.fromBufferAttribute(normal, index);
      outward.subVectors(vertex, centre);
      const reach = outward.length();
      outward.divideScalar(Math.max(reach, 1e-4));
      lumpNormal.lerp(outward, 0.55).normalize();
      normal.setXYZ(index, lumpNormal.x, lumpNormal.y, lumpNormal.z);
      uv[index * 2] = THREE.MathUtils.smoothstep(reach, 0.5, 1.0);
      uv[index * 2 + 1] = tint;
    }
    lump.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return lump;
  });
  const geometry = mergeGeometries(parts, false)!;
  parts.forEach((part) => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * A leaf-spray atlas drawn once on a canvas, so no image is fetched. The left
 * half is a cut-out rosette of leaves for crown cards; the right half is
 * opaque, mottled fill for the solid core. Grey, so instance colours tint it.
 */
let leafCardTexture: THREE.CanvasTexture | null = null;
export function getLeafCardTexture() {
  if (leafCardTexture) return leafCardTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const rng = seededRandom(90_211);
  context.clearRect(0, 0, 256, 128);
  // Right half: opaque mottled fill for the crown core.
  context.fillStyle = "rgb(236, 236, 236)";
  context.fillRect(128, 0, 128, 128);
  for (let dot = 0; dot < 220; dot++) {
    const shade = 190 + Math.floor(rng() * 66);
    context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    context.beginPath();
    context.arc(128 + rng() * 128, rng() * 128, 2 + rng() * 5, 0, Math.PI * 2);
    context.fill();
  }
  // Left half: a rosette of pointed leaves round a dense centre.
  context.fillStyle = "rgb(218, 218, 218)";
  context.beginPath();
  context.arc(64, 64, 17, 0, Math.PI * 2);
  context.fill();
  for (let leaf = 0; leaf < 15; leaf++) {
    const angle = (leaf / 15) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const reach = 24 + rng() * 14;
    const length = 22 + rng() * 9;
    const width = 7 + rng() * 3;
    const shade = 200 + Math.floor(rng() * 55);
    context.save();
    context.translate(64 + Math.cos(angle) * reach, 64 + Math.sin(angle) * reach);
    context.rotate(angle);
    context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    context.beginPath();
    context.moveTo(-length, 0);
    context.quadraticCurveTo(0, -width * 1.6, length, 0);
    context.quadraticCurveTo(0, width * 1.6, -length, 0);
    context.fill();
    context.strokeStyle = `rgba(120, 120, 120, 0.55)`;
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(-length * 0.9, 0);
    context.lineTo(length * 0.85, 0);
    context.stroke();
    context.restore();
  }
  leafCardTexture = new THREE.CanvasTexture(canvas);
  leafCardTexture.colorSpace = THREE.SRGBColorSpace;
  leafCardTexture.anisotropy = 4;
  return leafCardTexture;
}

/**
 * The near-tile crown: the leaf cluster, pulled in a little, with cut-out
 * leaf-spray cards set round its surface so the silhouette breaks into ragged
 * sprays with sky showing through, and each spray flutters on its own. 112
 * triangles. Leaf data moves to `bevLeaf`, as `uv` now addresses the atlas.
 */
export function createFoliageCardGeometry() {
  const core = createFoliageClusterGeometry();
  core.scale(0.86, 0.86, 0.86);
  core.setAttribute("bevLeaf", core.getAttribute("uv"));
  const coreUv = new Float32Array(core.getAttribute("position").count * 2);
  for (let index = 0; index < coreUv.length; index += 2) {
    coreUv[index] = 0.75;
    coreUv[index + 1] = 0.5;
  }
  core.setAttribute("uv", new THREE.BufferAttribute(coreUv, 2));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const leaf: number[] = [];
  const indices: number[] = [];
  const rng = seededRandom(51_877);
  const centre = new THREE.Vector3(0, 0.04, 0);
  const direction = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const across = new THREE.Vector3();
  const along = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const cornerNormal = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const total = 22;
  let cards = 0;
  for (let index = 0; index < total && cards < 16; index++) {
    // A golden-angle spiral spreads the cards evenly; the underside, which
    // nobody sees from the air, gets none.
    const y = 1 - (index + 0.5) / total * 2;
    if (y < -0.45) continue;
    const ring = Math.sqrt(1 - y * y);
    const theta = index * 2.399963;
    direction.set(Math.cos(theta) * ring, y, Math.sin(theta) * ring);
    facing.copy(direction).addScaledVector(up, 0.3).add(new THREE.Vector3((rng() - 0.5) * 0.4, 0, (rng() - 0.5) * 0.4)).normalize();
    tangent.crossVectors(facing, Math.abs(facing.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    bitangent.crossVectors(facing, tangent);
    const twist = rng() * Math.PI * 2;
    const size = 0.42 + rng() * 0.14;
    across.copy(tangent).multiplyScalar(Math.cos(twist)).addScaledVector(bitangent, Math.sin(twist)).multiplyScalar(size);
    along.copy(tangent).multiplyScalar(-Math.sin(twist)).addScaledVector(bitangent, Math.cos(twist)).multiplyScalar(size);
    const mid = centre.clone().addScaledVector(direction, 0.78 + rng() * 0.1);
    const base = positions.length / 3;
    const tint = rng();
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      corner.copy(mid).addScaledVector(across, u).addScaledVector(along, v);
      positions.push(corner.x, corner.y, corner.z);
      cornerNormal.subVectors(corner, centre).normalize().lerp(direction, 0.4).normalize();
      normals.push(cornerNormal.x, cornerNormal.y, cornerNormal.z);
      uvs.push(u < 0 ? 0.02 : 0.48, v < 0 ? 0.02 : 0.98);
      leaf.push(1, tint);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    cards++;
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  shell.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  shell.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  shell.setAttribute("bevLeaf", new THREE.Float32BufferAttribute(leaf, 2));
  shell.setIndex(indices);
  const geometry = mergeGeometries([core, shell], false)!;
  core.dispose();
  shell.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * A per-mesh view of a shared instanced geometry with per-instance tree data
 * added, such as `bevTreeRoot` (root x, ground y, z and the tree's full
 * height) and `bevLamp`. The shared vertex attributes are the same objects,
 * so their GPU buffers upload once.
 */
export function withTreeRoots(base: THREE.BufferGeometry, perInstance: Record<string, THREE.InstancedBufferAttribute>) {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(base.index);
  for (const [name, attribute] of Object.entries(base.attributes)) geometry.setAttribute(name, attribute);
  for (const [name, attribute] of Object.entries(perInstance)) geometry.setAttribute(name, attribute);
  geometry.boundingSphere = base.boundingSphere?.clone() ?? null;
  geometry.boundingBox = base.boundingBox?.clone() ?? null;
  return geometry;
}

/** A small string-free hash for picking a stable species from a position. */
export function treeSeed(x: number, z: number) {
  return Math.abs(Math.floor(Math.sin(x * 12.9898 + z * 78.233) * 43_758.545) % 2_147_483_646) + 1;
}

/**
 * A stable 0-1 value per spot, so lamp strengths vary without drawing from a
 * world's seeded random stream and moving everything placed afterwards.
 */
export function spotHash(x: number, z: number) {
  const value = Math.sin(x * 12.9898 + z * 78.233) * 43_758.545;
  return value - Math.floor(value);
}

type FoliageWindOptions = {
  /** Meshes carry a per-instance `bevTreeRoot` (see withTreeRoots). */
  rooted?: boolean;
  /** Bark: bends with the tree but keeps its own shading and no rustle. */
  bark?: boolean;
  /** Geometry `uv` holds cluster leaf data (createFoliageClusterGeometry). */
  leafUv?: boolean;
  /**
   * The far horizon canopy: once district tiles with real trees are shown
   * round the bird, its trunkless crowns shrink away inside their radius.
   */
  horizon?: boolean;
  /**
   * Leaf-card crowns (createFoliageCardGeometry): leaf data comes from
   * `bevLeaf`, and double-sided cards keep their outward normals.
   */
  cards?: boolean;
  /**
   * Meshes carry a per-instance `bevLamp` (direction toward the nearest
   * street or path light on the ground plane, then strength): after dark the
   * side of the tree facing it glows warm sodium amber.
   */
  lamp?: boolean;
};

// How dark it is, 0 by day to 1 at night; the lamp glow fades in with it.
export const LEAF_TINT = { value: new THREE.Vector3(1, 1, 1) };
export const FOLIAGE_NIGHT = { value: 0 };

/**
 * Wind sway and leaf shading for a foliage material. Rooted instanced trees
 * bend from their root as one; baked landmark crowns, fronds and trunks,
 * which have no root, bend with height above the ground instead.
 */
export function applyFoliageWind<T extends THREE.MeshStandardMaterial>(material: T, options: FoliageWindOptions = {}): T {
  const { rooted = false, bark = false, leafUv = false, horizon = false, cards = false, lamp = false } = options;
  material.onBeforeCompile = (shader) => {
    if (horizon) {
      shader.uniforms.bevInnerClear = HORIZON_MASS_INNER_RADIUS;
      shader.uniforms.bevInnerAnchor = HORIZON_MASS_ANCHOR;
    }
    shader.uniforms.bevFoliageWind = FOLIAGE_WIND;
    shader.uniforms.bevFoliageTime = FOLIAGE_TIME;
    shader.uniforms.bevFoliageFocus = FOLIAGE_FOCUS;
    shader.uniforms.bevFoliageSun = FOLIAGE_SUN;
    shader.uniforms.bevLeafTint = LEAF_TINT;
    shader.uniforms.bevFoliageNight = FOLIAGE_NIGHT;
    const defines = [
      cards ? "#define BEV_CARDS" : "",
      lamp ? "#define BEV_LAMP" : "",
      foliageLite ? "#define BEV_FOLIAGE_LITE" : "",
      rooted ? "#define BEV_ROOTED" : "",
      bark ? "#define BEV_BARK" : "",
      leafUv ? "#define BEV_LEAF_UV" : "",
      horizon ? "#define BEV_HORIZON" : "",
    ].filter(Boolean).join("\n");
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
${defines}
uniform vec4 bevFoliageWind;
uniform float bevFoliageTime;
uniform vec2 bevFoliageFocus;
uniform float bevFoliageNight;
#ifdef BEV_ROOTED
attribute vec4 bevTreeRoot;
#endif
#ifdef BEV_CARDS
attribute vec2 bevLeaf;
#endif
#ifdef BEV_LAMP
attribute vec4 bevLamp;
varying vec3 bevLampLight;
#endif
#ifdef BEV_HORIZON
uniform float bevInnerClear;
uniform vec2 bevInnerAnchor;
#endif
varying vec3 bevLeafPos;
varying float bevCrownY;
varying float bevGust;
varying float bevNear;
varying vec2 bevLeafData;`,
      )
      .replace(
        "#include <project_vertex>",
        `vec4 mvPosition = vec4( transformed, 1.0 );
#if defined( BEV_HORIZON ) && defined( USE_INSTANCING )
  // District tiles plant real trees out to 2,250 m; inside that, shrink
  // this backdrop's crowns to nothing, growing back in across the edge.
  if ( bevInnerClear > 0.0 ) {
    vec2 bevCentreXZ = ( modelMatrix * vec4( instanceMatrix[3].xyz, 1.0 ) ).xz;
    mvPosition.xyz *= smoothstep( 2050.0, 2350.0, length( bevCentreXZ - bevInnerAnchor ) );
  }
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec3 bevWorld = ( modelMatrix * mvPosition ).xyz;
#ifdef USE_INSTANCING
  // Crown shading runs from the instance centre's underside to its top.
  vec3 bevPivot = ( modelMatrix * vec4( instanceMatrix[3].xyz, 1.0 ) ).xyz;
  mat3 bevBasis = mat3( modelMatrix ) * mat3( instanceMatrix );
  float bevHalfH = max( length( vec3( bevBasis[0].y, bevBasis[1].y, bevBasis[2].y ) ), 0.3 );
  bevCrownY = clamp( ( bevWorld.y - bevPivot.y ) / bevHalfH, -1.0, 1.0 );
  vec3 bevNormalW = normalize( bevBasis * objectNormal );
#else
  vec3 bevNormalW = normalize( mat3( modelMatrix ) * objectNormal );
  bevCrownY = bevNormalW.y;
#endif
#ifdef BEV_ROOTED
  // Every part of one tree shares its root, so trunk and crown lumps bend
  // together, quadratically from the ground: the trunk curves, the top moves.
  vec3 bevRoot = ( modelMatrix * vec4( bevTreeRoot.xyz, 1.0 ) ).xyz;
  float bevTreeH = max( bevTreeRoot.w, 0.4 );
  float bevRise = clamp( ( bevWorld.y - bevRoot.y ) / bevTreeH, 0.0, 1.15 );
  float bevFlex = bevRise * bevRise * clamp( bevTreeH / 10.0, 0.1, 1.4 );
  vec2 bevAnchor = bevRoot.xz;
  float bevSeed = fract( sin( dot( bevAnchor, vec2( 0.1271, 0.3117 ) ) ) * 4375.85 ) * 6.2832;
#else
  // Baked meshes have no root: bend grows with height above the ground and
  // the phase stays continuous in world space (never quantised, which would
  // tear a crown), so a landmark's trees move together, gently sheared.
  float bevRise = clamp( bevWorld.y / 12.0, 0.0, 1.0 );
  float bevFlex = bevRise * bevRise;
  vec2 bevAnchor = bevWorld.xz;
  float bevSeed = sin( dot( bevAnchor, vec2( 0.041, 0.057 ) ) ) * 3.14;
#endif
bevLeafPos = bevWorld;
#ifdef BEV_LAMP
  // Street and path lights stand beside and a little below most crowns, so
  // the side and underside facing the light catch it. Worked out per vertex:
  // the glow is broad and soft, and this keeps it off the fragment cost.
  vec3 bevLampDir = normalize( vec3( bevLamp.x, -0.3, bevLamp.y ) );
  float bevFacing = clamp( dot( bevNormalW, bevLampDir ) * 0.6 + 0.4, 0.0, 1.0 );
  float bevLow = mix( 1.0, 0.18, smoothstep( -0.7, 0.8, bevCrownY ) );
  bevLampLight = vec3( 1.0, 0.6, 0.26 ) * ( bevLamp.z * bevFoliageNight * bevFacing * bevFacing * bevLow );
#endif
#ifdef BEV_CARDS
  bevLeafData = bevLeaf;
#elif defined( BEV_LEAF_UV )
  bevLeafData = uv;
#else
  bevLeafData = vec2( 1.0, 0.5 );
#endif
bevNear = 1.0 - smoothstep( 520.0, 1000.0, length( bevWorld.xz - bevFoliageFocus ) );
vec2 bevDir = bevFoliageWind.xy;
vec2 bevSide = vec2( -bevDir.y, bevDir.x );
float bevAlong = dot( bevAnchor, bevDir );
float bevAcross = dot( bevAnchor, bevSide );
// Gust fronts about 105 m apart roll downwind at ~9 m/s, broken into
// patches by a slow cross-wind swell so they never read as parallel bands.
float bevFront = 0.5 + 0.5 * sin( bevAlong * 0.06 - bevFoliageTime * 0.55 );
float bevPatch = 0.5 + 0.5 * sin( bevAcross * 0.019 + bevAlong * 0.008 - bevFoliageTime * 0.16 );
float bevGustRaw = bevFront * bevFront * ( 0.35 + 0.65 * bevPatch );
float bevMotion = step( 0.001, bevFoliageWind.z + bevFoliageWind.w );
bevGust = bevGustRaw * bevNear * bevMotion;
// Each tree sways at its own natural rate (0.22-0.38 Hz) and phase, so a
// park never rocks in lockstep; a passing gust pushes it over and lets go.
float bevRate = 1.9 + 0.5 * sin( bevSeed * 1.7 );
float bevWindAmt = bevFoliageWind.z + bevFoliageWind.w * bevGustRaw;
float bevSwayA = sin( bevFoliageTime * bevRate + bevSeed );
float bevSwayB = sin( bevFoliageTime * bevRate * 1.37 + bevSeed * 2.3 );
vec2 bevLean = bevDir * ( bevFoliageWind.z * 0.3 + bevFoliageWind.w * bevGustRaw * 0.85 + bevWindAmt * 0.55 * bevSwayA )
  + bevSide * ( bevWindAmt * 0.3 * bevSwayB );
vec3 bevOffset = vec3( bevLean.x, -length( bevLean ) * 0.12, bevLean.y ) * bevFlex;
#if !defined( BEV_BARK ) && !defined( BEV_FOLIAGE_LITE )
  // Leaf rustle: the crown surface ripples outward and back, phased by
  // position so neighbouring clumps move against each other.
  float bevRustle = sin( bevFoliageTime * 6.3 + bevSeed + dot( bevWorld, vec3( 1.31, 1.73, 1.17 ) ) );
  bevOffset += bevNormalW * ( bevRustle * ( 0.04 + 0.11 * bevWindAmt ) * min( bevRise * 1.4 + 0.25, 1.0 ) );
#endif
bevOffset *= bevNear * bevMotion;
mvPosition = modelViewMatrix * mvPosition;
mvPosition.xyz += mat3( viewMatrix ) * bevOffset;
gl_Position = projectionMatrix * mvPosition;`,
      );
    if (bark) {
      // Bark keeps its own shading; palm fronds and banana leaves in the
      // same mesh still catch the lamp glow.
      if (lamp) {
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${defines}\n#ifdef BEV_LAMP
varying vec3 bevLampLight;
#endif`)
          .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n#ifdef BEV_LAMP
// Warm sodium light on the lamp-facing side, added after the scene lights so
// it shows however dark the night is.
reflectedLight.indirectDiffuse += ( diffuseColor.rgb * 2.4 + vec3( 0.26, 0.13, 0.035 ) ) * bevLampLight;
#endif`);
      }
      return;
    }
    if (cards) {
      // Cards are double-sided but shade with the crown's outward normal on
      // both faces, so a card seen from behind does not turn dark.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""),
      );
      if (!THREE.ShaderChunk.normal_fragment_begin.includes("normal *= faceDirection;")) {
        console.warn("Leaf cards shade dark from behind: three.js normal_fragment_begin no longer matches the patch.");
      }
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${defines}
uniform vec3 bevLeafTint;
uniform vec4 bevFoliageSun;
uniform vec4 bevFoliageWind;
uniform float bevFoliageTime;
varying vec3 bevLeafPos;
varying float bevCrownY;
varying float bevGust;
varying float bevNear;
varying vec2 bevLeafData;
#ifdef BEV_LAMP
varying vec3 bevLampLight;
#endif`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
diffuseColor.rgb *= bevLeafTint;
// Shaded underside, sunlit top, dark gaps between the cluster's lumps.
float bevTop = smoothstep( -0.85, 0.75, bevCrownY );
float bevShade = mix( 0.6, 1.12, bevTop ) * mix( 0.6, 1.0, bevLeafData.x );
// Sunlit tops warm toward yellow-green, shaded undersides cool toward teal,
// the split that makes tropical canopy read as lush rather than olive.
diffuseColor.rgb *= mix( vec3( 0.84, 0.96, 1.06 ), vec3( 1.14, 1.1, 0.72 ), bevTop );
// Lumps run from cool deep green to warm sunlit olive.
diffuseColor.rgb *= mix( vec3( 0.9, 0.95, 1.03 ), vec3( 1.1, 1.08, 0.84 ), bevLeafData.y );
#ifndef BEV_FOLIAGE_LITE
  // Leaf clumps: three gyroid octaves (boughs ~7 m, clumps ~3 m, sprays
  // ~1.2 m) in rest-pose world space, so the pattern rides with the crown.
  // Each octave fades by its screen footprint, so none of them sparkles.
  vec3 bevP = bevLeafPos * 0.85;
  vec3 bevQ = bevLeafPos * 2.1 + 1.7;
  vec3 bevR = bevLeafPos * 5.2 + 3.1;
  float bevClumpA = dot( sin( bevP ), cos( bevP.yzx ) ) * 0.4;
  float bevClumpB = dot( sin( bevQ ), cos( bevQ.yzx ) ) * 0.4;
  float bevClumpC = dot( sin( bevR ), cos( bevR.yzx ) ) * 0.4;
  float bevFilterA = 1.0 - smoothstep( 0.35, 1.2, length( fwidth( bevP ) ) );
  float bevFilterB = 1.0 - smoothstep( 0.35, 1.2, length( fwidth( bevQ ) ) );
  float bevFilterC = 1.0 - smoothstep( 0.35, 1.2, length( fwidth( bevR ) ) );
  float bevLeaf = 0.15 * bevClumpA * bevFilterA + 0.17 * bevClumpB * bevFilterB + 0.13 * bevClumpC * bevFilterC;
  bevShade *= 1.0 + bevLeaf * ( 0.75 + 0.5 * bevTop ) * bevNear;
  // Sprays on the sunlit top flicker as the wind turns their leaves.
  float bevFlick = 0.5 + 0.5 * sin( bevFoliageTime * 4.1 + bevClumpB * 9.0 + bevClumpA * 5.0 );
  float bevWindHere = min( bevFoliageWind.z + bevFoliageWind.w * bevGust, 1.5 );
  bevShade *= 1.0 + 0.16 * max( bevClumpC, 0.0 ) * bevFilterC * bevFlick * bevTop * bevWindHere * bevNear;
#endif
// Leaves turn their paler undersides up as a gust passes, so the wind is
// visible as a travelling sheen even from far above.
bevShade *= 1.0 + 0.12 * bevGust;
diffuseColor.rgb *= bevShade;`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
// Cheap leaf translucency: a warm glow where you look toward the sun through
// the canopy, plus a soft wrap on sun-facing tops. Off at night.
vec3 bevNormalW = inverseTransformDirection( normal, viewMatrix );
vec3 bevViewDir = normalize( bevLeafPos - cameraPosition );
float bevSunDot = dot( bevNormalW, bevFoliageSun.xyz );
float bevBack = pow( saturate( dot( bevViewDir, bevFoliageSun.xyz ) ), 4.0 ) * saturate( 0.6 - bevSunDot );
float bevWrap = saturate( bevSunDot * 0.5 + 0.5 );
float bevGlow = ( 0.24 * bevBack + 0.07 * bevWrap * bevWrap * bevTop ) * bevFoliageSun.w;
reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 1.15, 1.22, 0.62 ) * bevGlow;
#ifdef BEV_LAMP
// Warm sodium light on the lamp-facing side, added after the scene lights so
// it shows however dark the night is.
reflectedLight.indirectDiffuse += ( diffuseColor.rgb * 2.4 + vec3( 0.26, 0.13, 0.035 ) ) * bevLampLight;
#endif`,
      );
  };
  // Patched and unpatched standard materials must not share a compiled program.
  material.customProgramCacheKey = () => `bev-foliage-v3-${material.alphaHash ? 1 : 0}-${foliageLite ? 1 : 0}-${rooted ? 1 : 0}${bark ? 1 : 0}${leafUv ? 1 : 0}${horizon ? 1 : 0}${cards ? 1 : 0}${lamp ? 1 : 0}`;
  return material;
}
