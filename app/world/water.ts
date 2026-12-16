import { DECK_TOP } from "./hatirjheel-deck";
import * as THREE from "three";
import type { BuildingCollider } from "./colliders";
import type { MapPoint } from "./types";

// One set of weather uniforms for every visible water batch.
export const waterSky = {
  uWaterBridge: { value: new THREE.Vector4(1e5, 1e5, 1, 0) },
  uWaterSplash: { value: [new THREE.Vector4(0, 0, 10, 0), new THREE.Vector4(0, 0, 10, 0)] },
  uWaterBird: { value: new THREE.Vector4() },
  uWaterSpan: { value: 2.55 },
  uWaterSpread: { value: 1 },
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
      uniform vec4 uWaterBird, uWaterBridge;
      uniform vec4 uWaterSplash[2];
      uniform vec2 uWaterHeading;
      uniform vec2 uWaterWind;
      uniform vec4 uWaterSun;
      uniform vec3 uWaterHaze;
      uniform float uWaterTime, uWaterDay, uWaterRain, uWaterSpan, uWaterSpread;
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
      // Continuous capillary waves, faded before their wavelength falls
      // below a pixel. A quantised noise grid shows as tiles at low sun.
      float detail = 1.-smoothstep(.12,1.1,length(fwidth(p)));
      float riffle = detail * sin(dot(flow,vec2(2.8,-3.7)) + 2.1*fine + 2.4*uWaterTime)
                            * cos(dot(flow,vec2(1.6,2.1)) + wave - 1.5*uWaterTime);
      chop += .45*riffle;
      float foam = 0.;
      for (int i = 0; i < 2; i++) {
        vec4 ring = uWaterSplash[i];
        if (ring.z < 2.4) {
          float age = ring.z;
          vec2 delta = p-ring.xy;
          float froth = sin(delta.x*22.+fine*3.+sin(delta.y*18.))
                      * sin(delta.y*29.-wave*4.+sin(delta.x*12.));
          float r = length(delta) - age*5.2 + .11*riffle + .055*froth;
          float pulse = (1.-smoothstep(.05,1.65,age))*ring.w;
          foam = min(1., foam + pulse * (.46+.24*froth+.17*chop) * (1.-smoothstep(.03,.29,abs(r))));
          chop += pulse * sin(9.*r) * (1.-smoothstep(.1,1.6,abs(r)));
        }
      }
      if (uWaterRain > .0 && length(cameraPosition - vWaterPoint) < 180.) {
        vec2 cell = p * .46;
        float phase = fract(dot(floor(cell), vec2(.317,.749)) + uWaterTime * 1.6);
        float ring = abs(length(fract(cell) - .5) - .46*phase);
        chop += uWaterRain * (1.-phase) * (1.-smoothstep(.0,.055,ring));
      }
      vec3 tilt = mat3(viewMatrix) * vec3(.085*wave + .042*riffle, 0., .10*chop);
      normal = normalize(normal + tilt);
      #ifdef USE_CLEARCOAT
        clearcoatNormal = normalize(clearcoatNormal + tilt);
      #endif
    `).replace("#include <opaque_fragment>", `
      vec3 rippleNormal = normalize(vec3(.085*wave + .042*riffle, 1., .095*chop));
      float fresnel = pow(1.-clamp(dot(eye,rippleNormal),0.,1.), 3.);
      vec3 skyTint = mix(uWaterHaze, vec3(.12,.34,.47), .42*uWaterDay);
      vec3 depthTint = vec3(.018,.105,.112) * (.22 + .78*uWaterDay);
      outgoingLight = mix(outgoingLight, depthTint, .43-.06*swell);
      outgoingLight = mix(outgoingLight, skyTint, (.12 + .61*fresnel) * (1.+.13*chop));
      outgoingLight += vec3(.008,.023,.041) * (1.+.32*chop) * (1.-uWaterDay);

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
        // Express the silhouette in wingspans so each species reflects at
        // the same scale as its actual flight model.
        vec2 offset = (p + slope*birdHeight - uWaterBird.xz + vec2(chop,wave)*.09) / uWaterSpan;
        float span = abs(dot(offset, vec2(-uWaterHeading.y,uWaterHeading.x)));
        float along = dot(offset,uWaterHeading) + span*.14;
        float wing = 1.-smoothstep(.03,.078,abs(along));
        wing *= 1.-smoothstep(.4,.5,span*(1.+.32*abs(uWaterBird.w)));
        float body = 1.-smoothstep(.13,.26,length(vec2(span*3.5,along)));
        outgoingLight *= 1.-.58*max(wing,body)*(1.-smoothstep(28.,65.,birdHeight));
      }
      float glint = max(0., dot(reflect(-eye, rippleNormal), uWaterSun.xyz));
      outgoingLight += mix(vec3(1.,.49,.17), vec3(1.,.95,.81), smoothstep(.05,.55,uWaterSun.y))
                       * uWaterSun.w * (.24*pow(glint,32.) + 1.75*pow(glint,420.));
      // Project the deck and its springings onto the broken surface in
      // bridge-local metres. Contact shade stays put as the viewer moves.
      vec2 relative = p-uWaterBridge.xy;
      if (dot(relative,relative) < 90000.) {
        mat2 localAxes = mat2(uWaterBridge.z, uWaterBridge.w, -uWaterBridge.w, uWaterBridge.z);
        vec2 local = localAxes*relative;
        vec2 reflected = localAxes*(slope*(${DECK_TOP}+.9-vWaterPoint.y) + vec2(chop,wave)*1.55) + local;
        float deck = (1.-smoothstep(12.,14.,abs(reflected.x))) * (1.-smoothstep(70.,92.,abs(reflected.y)));
        float shadow = (1.-smoothstep(10.,18.,abs(local.x))) * (1.-smoothstep(76.,95.,abs(local.y)));
        float pier = min(min(abs(local.y+50.),abs(local.y-5.)),abs(local.y-45.));
        pier = min(pier,abs(abs(local.y)-80.));
        float contact = 1.-smoothstep(1.4,4.8,length(vec2(abs(local.x)-10.4,pier)));
        // Intersect the reflected ray with the near rib plane. Disturb
        // the reflected height more than the base to break up long arcs.
        vec2 ray = localAxes*slope;
        if (abs(ray.x) > .18) {
          float h = (sign(local.x)*7.-local.x)/ray.x;
          float s = local.y + ray.y*h + 1.4*wave;
          if (h > 0. && h < 27. && abs(s) < 80.) {
            float rise = s < -50. ? 10.*sin((s+80.)*.10472)
                       : s < 5. ? 18.*sin((s+50.)*.05712)
                       : s < 45. ? 13.*sin((s-5.)*.07854)
                       : 11.*sin((s-45.)*.08976);
            float error = h - (${DECK_TOP}+.9-vWaterPoint.y) - rise + chop*(.6+.14*h);
            float rib = 1.-smoothstep(.3,1.25,abs(error));
            float shaft = min(min(abs(s+50.),abs(s-5.)),abs(s-45.));
            float column = (1.-smoothstep(.9,2.1,shaft))*(1.-smoothstep(3.6,5.,h));
            outgoingLight = mix(outgoingLight, vec3(.46,.45,.39)*(.08+.92*uWaterDay),
                                max(rib*.54,column*.67)*(1.-deck));
          }
        }
        outgoingLight = mix(outgoingLight, vec3(.11,.13,.125)*(.14+.86*uWaterDay), deck*.72);
        outgoingLight *= 1.-.45*shadow-.36*contact;
      }
      // The lake is opaque and the ground continues underneath it. Trace
      // through the surface to the diving bird so it remains in sight.
      if (birdHeight < 0. && birdHeight > -3. && eye.y > 0.) {
        vec3 ray = refract(-eye, rippleNormal, .75);
        vec2 delta = p + ray.xz * birdHeight / ray.y - uWaterBird.xz;
        vec2 uv = vec2(dot(delta, vec2(-uWaterHeading.y,uWaterHeading.x)),
                       dot(delta,uWaterHeading)) / uWaterSpan;
        float depth = -birdHeight;
        float blur = .009 + depth*.018;
        float halfSpan = mix(.34,.47,uWaterSpread);
        float reach = min(abs(uv.x)/halfSpan,1.);
        float sweep = .018 - .14*reach*reach;
        float chord = (.064 + .018*sin(5.*reach))*(1.-smoothstep(.48,1.,reach));
        float wings = max(abs(uv.y-sweep)-chord,abs(uv.x)-halfSpan);
        float body = length(vec2(uv.x*1.9, uv.y-.025))-.115;
        float head = length(vec2(uv.x, uv.y-.13))-.042;
        float tail = max(abs(uv.y+.135)-.08,abs(uv.x)-.038+.14*(uv.y+.1));
        float silhouette = 1.-smoothstep(-blur,blur,min(min(wings,body),min(head,tail)));
        vec3 submerged = vec3(.011,.058,.065)*(.35+.65*uWaterDay);
        outgoingLight = mix(outgoingLight,submerged,silhouette*(.85-.19*depth));
      }
      outgoingLight = mix(outgoingLight,vec3(.76,.94,.96)*(.28+.72*uWaterDay),foam);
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

// Two short bursts can coexist when the bird resurfaces before the entry
// droplets land. A single points draw is enough for both.
export function createDiveSpray(scene: THREE.Scene) {
  const bursts = [new THREE.Vector4(0, 0, 2, 0), new THREE.Vector4(0, 0, 2, 0)];
  const drops = 40;
  const positions = new THREE.BufferAttribute(new Float32Array(drops * bursts.length * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  const droplets = new THREE.PointsMaterial({
    color: 0xd6f5ff, size: 0.085, opacity: 0.72, transparent: true, depthWrite: false,
  });
  droplets.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float radius = length(gl_PointCoord-.5);
      diffuseColor.a *= 1.-smoothstep(.12,.5,radius);
      #include <opaque_fragment>
    `);
  };
  const spray = new THREE.Points(geometry, droplets);
  spray.visible = false;
  spray.frustumCulled = false;
  scene.add(spray);
  return {
    emit(point: THREE.Vector4) {
      bursts[point.w === 1 ? 0 : 1].copy(point);
    },
    update(dt: number) {
      let count = 0;
      for (const burst of bursts) {
        if (burst.z > 1.1) continue;
        burst.z += dt;
        const t = burst.z;
        for (let i = 0; i < drops; i++) {
          const angle = i * 2.4 + Math.sin(i * 7.3) * 0.4;
          const radius = (1.5 + (i * 7 % 11) * 0.35) * t;
          const height = t * ((3 + (i * 5 % 13) * 0.36) * burst.w - 9.81 * t);
          if (height > 0) positions.setXYZ(count++, burst.x + Math.sin(angle) * radius, 0.54 + height, burst.y + Math.cos(angle) * radius);
        }
      }
      spray.visible = count > 0;
      if (count) {
        geometry.setDrawRange(0, count);
        positions.needsUpdate = true;
      }
    },
  };
}
