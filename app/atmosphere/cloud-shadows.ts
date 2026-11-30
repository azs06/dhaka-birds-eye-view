import * as THREE from "three";

// Drifting cloud shadows. Soft patches of shade roll across the whole city
// with the wind, so parks, roofs, roads and water brighten and dim in slow
// waves that read from any height. They are a fake, worked out per pixel from
// world position in the shared lighting code: no geometry, no draw calls and
// no shadow-map passes, and every lit material gets them without being
// touched. x/y: the pattern's drift offset in metres; z: the noise threshold
// (lower = more cloud); w: how much direct sun a cloud takes away (0 = off).
// It is a plain object on purpose: three deep-copies vectors when it clones
// a material's uniforms, but shares plain objects, so one write per frame
// reaches every material.
export const CLOUD_SHADOW = { x: 0, y: 0, z: 0.6, w: 0 };
export let cloudShadowDriftSpeed = 6;
export function setCloudShadowDriftSpeed(speed: number) {
  cloudShadowDriftSpeed = speed;
}
function installCloudShadows() {
  // Always re-pointed, so a hot reload of this module does not leave the
  // shaders reading the previous copy's object.
  for (const lib of [THREE.ShaderLib.standard, THREE.ShaderLib.physical, THREE.ShaderLib.toon]) {
    lib.uniforms.bevCloudShadow = { value: CLOUD_SHADOW };
  }
  if (THREE.ShaderChunk.lights_pars_begin.includes("bevCloudShadow")) return;
  // Lambert, Phong and shadow materials also include these chunks but carry
  // no such uniform; it reads as zero there, which switches the effect off.
  THREE.ShaderChunk.lights_pars_begin += /* glsl */ `
uniform vec4 bevCloudShadow;
float bevCloudLightAt( vec3 viewPosition ) {
  if ( bevCloudShadow.w <= 0.0 ) return 1.0;
  // The view matrix is a rigid transform, so its transpose undoes it.
  vec3 world = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  vec2 q = ( world.xz + bevCloudShadow.xy ) * 0.0052;
  // Domain-warped sines: cheap, smooth and irregular enough at city scale.
  float n = sin( q.x + 1.7 * sin( q.y * 0.63 + 0.4 ) ) * sin( q.y * 0.87 + 1.3 * sin( q.x * 0.51 + 1.1 ) );
  n += 0.45 * sin( q.x * 2.3 - q.y * 1.4 + 2.0 * sin( q.y * 1.2 ) ) * sin( q.y * 2.1 + q.x * 0.8 + 0.7 );
  float cover = smoothstep( bevCloudShadow.z - 0.3, bevCloudShadow.z + 0.3, n );
  // The cloud layer itself sits above 700 m and is never shaded.
  cover *= 1.0 - smoothstep( 420.0, 640.0, world.y );
  return 1.0 - bevCloudShadow.w * cover;
}
`;
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin
    .replace(
      "vec3 geometryPosition = - vViewPosition;",
      "vec3 geometryPosition = - vViewPosition;\nfloat bevCloudLight = bevCloudLightAt( geometryPosition );",
    )
    .replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      // Index 0 is the sun: shadow-casting lights sort first, and the
      // lightning flash casts none.
      "getDirectionalLightInfo( directionalLight, directLight );\n\t\t#if ( UNROLLED_LOOP_INDEX == 0 )\n\t\tdirectLight.color *= bevCloudLight;\n\t\t#endif",
    );
  // The patch is by string match; say so if a three.js upgrade moves the text.
  if (!THREE.ShaderChunk.lights_fragment_begin.includes("directLight.color *= bevCloudLight;")
    || !THREE.ShaderChunk.lights_fragment_begin.includes("float bevCloudLight =")) {
    console.warn("Cloud shadows are off: three.js lights_fragment_begin no longer matches the patch.");
  }
}
installCloudShadows();
