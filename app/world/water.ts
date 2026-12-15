import * as THREE from "three";
import type { BuildingCollider } from "./colliders";
import type { MapPoint } from "./types";

// One set of weather uniforms for every visible water batch.
export const waterSky = {
  uWaterBird: { value: new THREE.Vector4() },
  uWaterHeading: { value: new THREE.Vector2() },
  uWaterTime: { value: 0 },
  uWaterWind: { value: new THREE.Vector2() },
  uWaterSun: { value: new THREE.Vector4() },
  uWaterHaze: { value: new THREE.Color() },
  uWaterDay: { value: 1 },
  uWaterRain: { value: 0 },
};

// Sparse shore lights in a 32 km square. Sample along the reflected sightline
// so streaks run toward the viewer, including when the camera turns.
export function createWaterMaterial(options: THREE.MeshPhysicalMaterialParameters, banks: Iterable<MapPoint[]>) {
  const material = new THREE.MeshPhysicalMaterial(options);
  const size = 2048;
  const lights = new Uint8Array(size * size * 2);
  for (const points of banks) {
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i];
      const [endX, endZ] = points[(i + 1) % points.length];
      const steps = Math.ceil(Math.hypot(endX - x, endZ - z) / 12);
      for (let j = 0; j < steps; j++) {
        const u = Math.floor((x + (endX - x) * j / steps) / 16) + size / 2;
        const v = Math.floor((z + (endZ - z) * j / steps) / 16) + size / 2;
        if (u < 0 || v < 0 || u >= size || v >= size) continue;
        const hash = Math.imul(u * 7919 + v, 2654435761) >>> 24;
        lights[(v * size + u) * 2] = hash > 110 ? hash : 0;
      }
    }
  }
  const shore = new THREE.DataTexture(lights, size, size, THREE.RGFormat);
  shore.magFilter = shore.minFilter = THREE.LinearFilter;
  shore.needsUpdate = true;
  material.addEventListener("dispose", () => shore.dispose());
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, waterSky, { uWaterBank: { value: shore } });
    shader.vertexShader = "varying vec3 vWaterPoint;\n" + shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
       vWaterPoint = (modelMatrix * vec4(transformed, 1.)).xyz;`,
    );
    shader.fragmentShader = `
      varying vec3 vWaterPoint;
      uniform sampler2D uWaterBank;
      uniform vec4 uWaterBird;
      uniform vec2 uWaterHeading;
      uniform vec2 uWaterWind;
      uniform vec4 uWaterSun;
      uniform vec3 uWaterHaze;
      uniform float uWaterTime, uWaterDay, uWaterRain;
    ` + shader.fragmentShader.replace("#include <clearcoat_normal_fragment_maps>", `
      #include <clearcoat_normal_fragment_maps>
      vec2 p = vWaterPoint.xz;
      vec3 eye = isOrthographic ? vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z)
                                 : normalize(cameraPosition - vWaterPoint);
      vec2 flow = p - uWaterWind * uWaterTime * .23;
      float eddy = sin(flow.x*.061 + flow.y*.115) + sin(flow.y*.091-flow.x*.079);
      flow += vec2(eddy*2.,sin(eddy*2. + flow.x*.093));
      float swell = sin(dot(flow, vec2(.37,.27)) + sin(flow.y*.17 + uWaterTime*.6));
      float wave = sin(dot(flow, vec2(-.63,.89)) + swell * 1.7 + uWaterTime);
      float fine = sin(dot(p, vec2(.79,1.62)) + wave * 2. + uWaterTime*1.8);
      float chop = .28*swell + .34*wave + .38*fine;
      float sparkle = fract(52.982 * fract(dot(floor(p*1.7), vec2(.06711,.00584))));
      chop += .34*(sparkle-.5);
      if (uWaterRain > .0 && length(cameraPosition - vWaterPoint) < 180.) {
        vec2 cell = p * .46;
        float phase = fract(dot(floor(cell), vec2(.317,.749)) + uWaterTime * 1.6);
        float ring = abs(length(fract(cell) - .5) - .46*phase);
        chop += uWaterRain * (1.-phase) * (1.-smoothstep(.0,.055,ring));
      }
      vec3 tilt = mat3(viewMatrix) * vec3(.085*wave, 0., .10*chop);
      normal = normalize(normal + tilt);
      #ifdef USE_CLEARCOAT
        clearcoatNormal = normalize(clearcoatNormal + tilt);
      #endif
    `).replace("#include <opaque_fragment>", `
      float fresnel = pow(1.-clamp(eye.y,0.,1.), 3.);
      vec3 skyTint = mix(uWaterHaze, vec3(.12,.34,.47), .42*uWaterDay);
      outgoingLight = mix(outgoingLight, skyTint, (.16 + .36*fresnel) * (1.+.22*chop));
      outgoingLight += vec3(.008,.023,.041) * (1.+.32*chop) * (1.-uWaterDay);
      vec3 rippleNormal = normalize(vec3(.085*wave, 1., .075*chop));
      // Trace the mirrored view toward the opposite bank. The green
      // channel stores roof heights in metres, red stores shore lights.
      vec2 slope = -eye.xz / max(.055, eye.y);
      vec2 disturbed = p + vec2(wave, chop)*2.5;
      if (eye.y > .025 && eye.y < .96) {
        float reach = min(1., 2.4/max(length(slope), .01));
        float skyline = 0.;
        for (int i=0; i<14; i++) {
          float h = (4.+float(i)*8.) * reach;
          float roof = texture2D(uWaterBank, (disturbed+slope*h)/32768.+.5).g*255.;
          skyline = max(skyline, smoothstep(h-3.,h+4.,roof)*(1.-.033*float(i)));
        }
        vec3 facade = mix(vec3(.009,.014,.021), vec3(.17,.16,.155), uWaterDay);
        outgoingLight = mix(outgoingLight, facade, skyline*(.51+.19*chop)*smoothstep(.025,.12,eye.y));
      }
      // A compact wing silhouette in the reflected ray at the bird's height.
      float birdHeight = uWaterBird.y - vWaterPoint.y;
      if (birdHeight > 0. && birdHeight < 65. && eye.y > .05) {
        vec2 offset = p + slope*birdHeight - uWaterBird.xz + vec2(chop,wave)*.38;
        float span = abs(dot(offset, vec2(-uWaterHeading.y,uWaterHeading.x)));
        float along = dot(offset,uWaterHeading) + span*.14;
        float wing = 1.-smoothstep(.22,.54,abs(along));
        wing *= 1.-smoothstep(2.7,3.7,span*(1.+.32*abs(uWaterBird.w)));
        float body = 1.-smoothstep(.65,1.,length(vec2(span*2.4,along)));
        outgoingLight *= 1.-.58*max(wing,body)*(1.-smoothstep(28.,65.,birdHeight));
      }
      float glint = max(0., dot(reflect(-eye, rippleNormal), uWaterSun.xyz));
      outgoingLight += mix(vec3(1.,.49,.17), vec3(1.,.95,.81), smoothstep(.05,.55,uWaterSun.y))
                       * uWaterSun.w * (.45*pow(glint,32.) + 3.*pow(glint,320.));
      if (uWaterDay < 1.) {
        vec2 ray = -eye.xz / max(.28, eye.y);
        vec2 uv = (p + vec2(wave, swell)*3.) / 32768. + .5;
        float glow = 0.;
        for(int i=0; i<8; i++) {
          float h = 3.+float(i)*5.;
          glow += texture2D(uWaterBank, uv + ray*h/32768.).r * (1.-h*.023);
        }
        outgoingLight += vec3(1.,.56,.22) * (1.-uWaterDay) * glow *
                         (.018 + .36 * smoothstep(.28,.96,chop));
      }
      #include <opaque_fragment>
    `);
  };
  function mapRoofs(buildings: BuildingCollider[]) {
    // Same 16 m grid as the banks. Populate once after the districts commit.
    for (const b of buildings) {
      if (b.top < 3) continue;
      const left = Math.max(0, Math.floor((b.x - b.halfWidth) / 16 + size / 2));
      const right = Math.min(size - 1, Math.floor((b.x + b.halfWidth) / 16 + size / 2));
      const near = Math.max(0, Math.floor((b.z - b.halfDepth) / 16 + size / 2));
      const far = Math.min(size - 1, Math.floor((b.z + b.halfDepth) / 16 + size / 2));
      for (let v = near; v <= far; v++) for (let u = left; u <= right; u++) {
        const index = (v * size + u) * 2 + 1;
        lights[index] = Math.min(255, Math.max(lights[index], b.top));
      }
    }
    shore.needsUpdate = true;
  }
  return Object.assign(material, { mapRoofs });
}
