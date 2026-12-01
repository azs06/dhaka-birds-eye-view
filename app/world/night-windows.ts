import * as THREE from "three";

// Every building in the world funnels into a handful of shared materials — four
// merged OSM batches, three procedural-tile instance buckets, three immediate-mass
// buckets. Adding real window geometry across ±12 km is impossible, but a
// procedural window grid evaluated in the fragment shader costs no geometry, no
// draw calls, and no extra materials, and it works identically for merged meshes
// and InstancedMesh because it is driven entirely by world position and normal.
export const NIGHT_WINDOW_GLOW = { value: 0 };
export const NIGHT_WINDOW_TINT = { value: new THREE.Color(0xffc074) };
export const HORIZON_MASS_INNER_RADIUS = { value: 0 };
export const HORIZON_MASS_ANCHOR = { value: new THREE.Vector2(0, 0) };
export const NIGHT_WINDOW_FOCUS = { value: new THREE.Vector2(0, 0) };

/**
 * `dayFacade` also dresses generic city buildings for daylight: darker window
 * bands and a floor line per storey on walls, curtain-wall mullions and a sky
 * sheen on blue glass, and upward faces weathered to concrete grey so a cream
 * building does not carry a cream roof. Landmark glass leaves it off.
 */
export function applyNightWindows(
  material: THREE.MeshStandardMaterial,
  density = 0.5,
  dayFacade = false,
  innerClearUniform?: { value: number },
) {
  const densityUniform = { value: density };
  const nextDefines: Record<string, unknown> = { ...material.defines };
  if (dayFacade) nextDefines.BEV_DAY_FACADE = "";
  if (innerClearUniform) nextDefines.BEV_INNER_CLEAR = "";
  material.defines = nextDefines;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bevNightGlow = NIGHT_WINDOW_GLOW;
    shader.uniforms.bevWindowTint = NIGHT_WINDOW_TINT;
    shader.uniforms.bevWindowDensity = densityUniform;
    shader.uniforms.bevFocusXZ = NIGHT_WINDOW_FOCUS;
    if (innerClearUniform) {
      shader.uniforms.bevInnerClear = innerClearUniform;
      shader.uniforms.bevInnerAnchor = HORIZON_MASS_ANCHOR;
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 bevWorldPos;
varying vec3 bevWorldNormal;
#ifdef BEV_INNER_CLEAR
uniform float bevInnerClear;
uniform vec2 bevInnerAnchor;
#endif`,
      )
      // `begin_vertex` is where `transformed` first exists, and `objectNormal`
      // has already been set by `beginnormal_vertex` above it.
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#if defined( BEV_INNER_CLEAR ) && defined( USE_INSTANCING )
  float bevInnerClip = 0.0;
  if ( bevInnerClear > 0.0 ) {
    vec3 bevInstCenter = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    float bevAnchorDist = length( bevInstCenter.xz - bevInnerAnchor );
    if ( bevAnchorDist < bevInnerClear ) {
      bevInnerClip = 1.0;
    } else {
      float bevBand = smoothstep( bevInnerClear, bevInnerClear + 340.0, bevAnchorDist );
      transformed.y = -0.5 + ( transformed.y + 0.5 ) * bevBand;
    }
  }
#endif
#ifdef USE_INSTANCING
  bevWorldPos = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  bevWorldNormal = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal );
#else
  bevWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  bevWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
#endif`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
#if defined( BEV_INNER_CLEAR ) && defined( USE_INSTANCING )
  if ( bevInnerClip > 0.5 ) {
    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  }
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 bevWorldPos;
varying vec3 bevWorldNormal;
uniform float bevNightGlow;
uniform float bevWindowDensity;
uniform vec3 bevWindowTint;
uniform vec2 bevFocusXZ;
#ifdef BEV_DAY_FACADE
float bevGlass = 0.0;
#endif`,
      )
      // `diffuseColor` now holds the material colour times the instance colour.
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#ifdef BEV_DAY_FACADE
{
  float bevMaxC = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
  float bevMinC = min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
  float bevSat = ( bevMaxC - bevMinC ) / max( bevMaxC, 0.001 );
  float bevLum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  // Tin sheets and plastic tanks (saturated or near black) keep their colour.
  float bevKeep = max( smoothstep( 0.86, 0.93, bevSat ), 1.0 - smoothstep( 0.012, 0.03, bevLum ) );
  bevGlass = smoothstep( 0.42, 0.6, ( diffuseColor.b - diffuseColor.r ) / max( diffuseColor.b, 0.001 ) ) * ( 1.0 - bevKeep );
  float bevUpD = smoothstep( 0.55, 0.85, bevWorldNormal.y );
  float bevWallD = 1.0 - smoothstep( 0.30, 0.58, abs( bevWorldNormal.y ) );
  // Roofs: rain-stained concrete, a little lighter over pale buildings, in
  // broad patches so neighbouring slabs differ.
  float bevPatch = fract( sin( dot( floor( bevWorldPos.xz / 9.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  float bevRoofShade = 0.13 + 0.15 * bevLum + 0.05 * bevPatch;
  vec3 bevRoofColor = bevRoofShade * vec3( 1.0, 0.985, 0.95 );
  diffuseColor.rgb = mix( diffuseColor.rgb, bevRoofColor, bevUpD * ( 1.0 - bevKeep ) * 0.92 );
  // Walls: the same facade cells the night windows use, filtered the same way.
  float bevAcrossD = abs( bevWorldNormal.x ) > abs( bevWorldNormal.z ) ? bevWorldPos.z : bevWorldPos.x;
  vec2 bevCellD = vec2( bevAcrossD / 4.6, bevWorldPos.y / 3.75 );
  vec2 bevFwD = max( fwidth( bevCellD ), vec2( 0.001 ) );
  vec2 bevUvD = fract( bevCellD );
  float bevMipD = smoothstep( 0.28, 1.1, max( bevFwD.x, bevFwD.y ) );
  float bevPaneXD = smoothstep( 0.2 - bevFwD.x, 0.2 + bevFwD.x, bevUvD.x )
    * ( 1.0 - smoothstep( 0.74 - bevFwD.x, 0.74 + bevFwD.x, bevUvD.x ) );
  float bevPaneYD = smoothstep( 0.3 - bevFwD.y, 0.3 + bevFwD.y, bevUvD.y )
    * ( 1.0 - smoothstep( 0.72 - bevFwD.y, 0.72 + bevFwD.y, bevUvD.y ) );
  float bevBand = mix( bevPaneYD * ( 0.14 + 0.86 * bevPaneXD ), 0.25, bevMipD );
  float bevFloorLine = mix( 1.0 - smoothstep( 0.07 - bevFwD.y, 0.07 + bevFwD.y, bevUvD.y ), 0.07, bevMipD );
  float bevMasonry = 1.0 - bevWallD * ( 0.36 * bevBand + 0.14 * bevFloorLine );
  // Curtain wall: thin dark mullions on panes that brighten toward the sky.
  float bevMullionLine = 1.0 - smoothstep( 0.1 - bevFwD.x, 0.1 + bevFwD.x, bevUvD.x );
  float bevMullion = mix( max( bevMullionLine, bevFloorLine ), 0.16, bevMipD );
  float bevSheen = 0.82 + 0.5 * smoothstep( 8.0, 110.0, bevWorldPos.y );
  float bevCurtain = mix( 1.0, bevSheen * ( 1.0 - 0.42 * bevMullion ), bevWallD );
  diffuseColor.rgb *= mix( bevMasonry, bevCurtain, bevGlass );
}
#endif`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
#ifdef BEV_DAY_FACADE
  roughnessFactor = mix( roughnessFactor, 0.24, bevGlass * ( 1.0 - smoothstep( 0.55, 0.85, bevWorldNormal.y ) ) );
#endif`,
      )
      // `totalEmissiveRadiance` is already declared and populated at this point,
      // so window light adds on top of whatever emissive the material had.
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
if ( bevNightGlow > 0.001 ) {
  float bevWall = 1.0 - smoothstep( 0.30, 0.58, abs( bevWorldNormal.y ) );
  // Roofs and the first storey stay dark: lit windows start above street level.
  float bevStorey = smoothstep( 3.0, 7.0, bevWorldPos.y );
  // Compute facade cell coordinates and screen-space derivatives outside the
  // fragment-dependent branch so GLSL fwidth() stays defined across cutoffs.
  float bevAcross = abs( bevWorldNormal.x ) > abs( bevWorldNormal.z ) ? bevWorldPos.z : bevWorldPos.x;
  vec2 bevCell = vec2( bevAcross / 4.6, bevWorldPos.y / 3.75 );
  vec2 bevFw = max( fwidth( bevCell ), vec2( 0.001 ) );
  if ( bevWall * bevStorey > 0.001 ) {
    vec2 bevId = floor( bevCell );
    vec2 bevUv = fract( bevCell );
    // Filter window edges with screen-space derivatives and blend toward the
    // average lit density once a cell shrinks below ~2 pixels, eliminating
    // sub-pixel moire and sparkle across distant facades at night.
    float bevPaneX = smoothstep( 0.17 - bevFw.x, 0.17 + bevFw.x, bevUv.x )
      * ( 1.0 - smoothstep( 0.70 - bevFw.x, 0.70 + bevFw.x, bevUv.x ) );
    float bevPaneY = smoothstep( 0.24 - bevFw.y, 0.24 + bevFw.y, bevUv.y )
      * ( 1.0 - smoothstep( 0.76 - bevFw.y, 0.76 + bevFw.y, bevUv.y ) );
    float bevPane = bevPaneX * bevPaneY;
    // Stable per-window hash so a given window keeps its state frame to frame.
    float bevNoise = fract( sin( dot( bevId, vec2( 37.31, 271.9 ) ) ) * 43758.5453 );
    float bevLit = step( 1.0 - bevWindowDensity, bevNoise );
    float bevWarmth = 0.55 + 0.75 * fract( bevNoise * 17.13 );
    float bevMip = smoothstep( 0.28, 1.1, max( bevFw.x, bevFw.y ) );
    float bevWindow = mix( bevPane * bevLit * bevWarmth, 0.255 * bevWindowDensity, bevMip );
    float bevHorizonFade = 1.0 - smoothstep( 2800.0, 8800.0, length( bevWorldPos.xz - bevFocusXZ ) );
    totalEmissiveRadiance += bevWindowTint * ( bevWindow * bevWall * bevStorey * bevNightGlow * bevHorizonFade );
  }
}`,
      );
  };
  // Patched and unpatched standard materials must not share a compiled program.
  material.customProgramCacheKey = () => `bev-night-windows-${density}-${dayFacade}-${material.alphaHash ? 1 : 0}-${innerClearUniform ? 1 : 0}`;
  return material;
}
