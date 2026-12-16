import { DECK_TOP } from "./hatirjheel-deck";
import * as THREE from "three";
import type { BuildingCollider } from "./colliders";
import type { MapPoint } from "./types";

export const WATER_WAKE_SLOTS = 6;

// One set of weather uniforms for every visible water batch.
export const waterSky = {
  uWaterBridge: { value: new THREE.Vector4(1e5, 1e5, 1, 0) },
  uWaterSplash: { value: [new THREE.Vector4(0, 0, 10, 0), new THREE.Vector4(0, 0, 10, 0)] },
  // Trailing wake/skim wave emitters (x, z, age, intensity) forming a curved
  // Kelvin V-wake via Huygens superposition when skimming or submerged.
  uWaterWake: {
    value: Array.from({ length: WATER_WAKE_SLOTS }, () => new THREE.Vector4(0, 0, 10, 0)),
  },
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
      uniform vec4 uWaterWake[${WATER_WAKE_SLOTS}];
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
      float windSpeed = length(uWaterWind);
      float windAmp = clamp(.55 + windSpeed * .08, .55, 1.45);
      vec2 windDir = windSpeed > .01 ? uWaterWind / windSpeed : vec2(.6, .8);
      vec2 windCross = vec2(-windDir.y, windDir.x);
      vec2 flow = p - uWaterWind * uWaterTime * .23;
      float eddy = sin(flow.x*.061 + flow.y*.115) + sin(flow.y*.091-flow.x*.079);
      flow += vec2(eddy*2.,sin(eddy*2. + flow.x*.093));
      // Directional wind-aligned gravity swell + cross-swell + capillary chop.
      float phaseA = dot(flow, windDir*.42 + windCross*.16) + sin(flow.y*.17 + uWaterTime*.6) - uWaterTime*.85;
      float phaseB = dot(flow, -windDir*.58 + windCross*.78) + sin(phaseA)*1.1 + uWaterTime*1.15;
      float swell = sin(phaseA);
      float wave = sin(phaseB);
      float fine = sin(dot(p, vec2(.79,1.62)) + wave * 2. + uWaterTime*1.8);
      float chop = (.28*swell + .34*wave + .38*fine) * windAmp;
      // Continuous capillary waves, faded before their wavelength falls
      // below a pixel. A quantised noise grid shows as tiles at low sun.
      float detail = 1.-smoothstep(.12,1.1,length(fwidth(p)));
      float riffle = detail * sin(dot(flow,vec2(2.8,-3.7)) + 2.1*fine + 2.4*uWaterTime)
                            * cos(dot(flow,vec2(1.6,2.1)) + wave - 1.5*uWaterTime);
      chop += .45*riffle * windAmp;

      float foam = 0.;
      vec2 waveSlope = vec2(.085*wave + .042*riffle, .095*chop) * windAmp;

      // Dispersive gravity-capillary splash wave packets with cylindrical
      // spreading attenuation and physical radial normal perturbation.
      for (int i = 0; i < 2; i++) {
        vec4 ring = uWaterSplash[i];
        if (ring.z < 3.6 && ring.w > 0.) {
          float age = ring.z;
          vec2 delta = p - ring.xy;
          float dist = length(delta);
          if (dist < 24.) {
            vec2 dir = dist > .02 ? delta / dist : vec2(1., 0.);
            float front = age * 4.8;
            float lag = dist - front;
            float spread = 1. / sqrt(1. + dist * .32);
            float decay = exp(-age * .72) * ring.w * spread;
            // Leading gravity crest + trailing dispersive capillary packet.
            float packet = exp(-lag*lag / (1.1 + age * 1.4)) * (1. - smoothstep(.35, 1.8, lag));
            float k = 4.2 + clamp(-lag * .75, 0., 5.5);
            float phase = k * lag - age * 2.4;
            float slope = cos(phase) * packet * decay;
            waveSlope += dir * slope * .52;
            chop += sin(phase) * packet * decay * 1.15;
            // Breaking whitecap foam right behind the splash rim & inner cavity boil.
            float froth = sin(delta.x*22.+fine*3.+sin(delta.y*18.))
                        * sin(delta.y*29.-wave*4.+sin(delta.x*12.));
            float rimDist = abs(dist - age * 4.3 + .12*riffle + .06*froth);
            float rimPulse = (1. - smoothstep(.04, 1.9, age)) * ring.w;
            float rimFoam = rimPulse * (.48 + .25*froth + .16*chop) * (1. - smoothstep(.04, .36 + age*.12, rimDist));
            float boil = (1. - smoothstep(.0, 1.35, age)) * ring.w * (1. - smoothstep(.3, 1.6, dist)) * (.45 + .35*froth);
            foam = min(1., foam + rimFoam + boil * .65);
          }
        }
      }

      // Trailing wake / skim wave emitters: circular wave packets from the
      // bird's path superpose into a curved Kelvin V-wake and surface boil.
      for (int i = 0; i < ${WATER_WAKE_SLOTS}; i++) {
        vec4 wake = uWaterWake[i];
        if (wake.z < 2.2 && wake.w > 0.) {
          float age = wake.z;
          vec2 delta = p - wake.xy;
          float dist = length(delta);
          if (dist < 11.) {
            vec2 dir = dist > .02 ? delta / dist : vec2(1., 0.);
            float lag = dist - age * 3.1;
            float env = exp(-lag*lag / (.45 + age * .7)) * exp(-age * 1.15) * wake.w / sqrt(1. + dist * .45);
            float phase = 5.4 * lag;
            waveSlope += dir * cos(phase) * env * .28;
            chop += sin(phase) * env * .65;
            float wakeFoam = (1. - smoothstep(.0, 1.1, age)) * wake.w * (1. - smoothstep(.18, .95 + age*.35, dist));
            foam = min(1., foam + wakeFoam * (.34 + .22*fine));
          }
        }
      }

      if (uWaterRain > .0 && length(cameraPosition - vWaterPoint) < 180.) {
        vec2 cell = p * .46;
        float phase = fract(dot(floor(cell), vec2(.317,.749)) + uWaterTime * 1.6);
        float ring = abs(length(fract(cell) - .5) - .46*phase);
        chop += uWaterRain * (1.-phase) * (1.-smoothstep(.0,.055,ring));
      }
      vec3 tilt = mat3(viewMatrix) * vec3(waveSlope.x, 0., waveSlope.y);
      normal = normalize(normal + tilt);
      #ifdef USE_CLEARCOAT
        clearcoatNormal = normalize(clearcoatNormal + tilt);
      #endif
    `).replace("#include <opaque_fragment>", `
      vec3 rippleNormal = normalize(vec3(waveSlope.x, 1., waveSlope.y));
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

// Physical droplet pool (one Points draw call): forward-sheared entry splash
// crowns, Worthington central jets, emergence bursts, skim mist, and wet
// droplets shedding off the wings after resurfacing.
export function createDiveSpray(scene: THREE.Scene) {
  const MAX_DROPS = 180;
  const px = new Float32Array(MAX_DROPS);
  const py = new Float32Array(MAX_DROPS);
  const pz = new Float32Array(MAX_DROPS);
  const vx = new Float32Array(MAX_DROPS);
  const vy = new Float32Array(MAX_DROPS);
  const vz = new Float32Array(MAX_DROPS);
  const age = new Float32Array(MAX_DROPS);
  const life = new Float32Array(MAX_DROPS);
  const drag = new Float32Array(MAX_DROPS);
  age.fill(10);

  let cursor = 0;
  let rng = 1337;
  const nextRand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967295;
  };

  const positions = new THREE.BufferAttribute(new Float32Array(MAX_DROPS * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  const droplets = new THREE.PointsMaterial({
    color: 0xe2f7ff, size: 0.11, opacity: 0.78, transparent: true, depthWrite: false,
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

  function spawnDrop(
    x: number, y: number, z: number,
    dvx: number, dvy: number, dvz: number,
    maxAge: number, airDrag: number,
  ) {
    const slot = cursor;
    cursor = (cursor + 1) % MAX_DROPS;
    px[slot] = x;
    py[slot] = y;
    pz[slot] = z;
    vx[slot] = dvx;
    vy[slot] = dvy;
    vz[slot] = dvz;
    age[slot] = 0;
    life[slot] = maxAge;
    drag[slot] = airDrag;
  }

  return {
    // Launch a forward-sheared splash crown + central cavity plume scaled by
    // impact energy and inheriting forward momentum from the bird.
    emitSplash(x: number, z: number, birdVx: number, birdVz: number, strength: number, isEntry: boolean) {
      const crownCount = Math.round(36 + strength * 28);
      const carry = isEntry ? 0.36 : 0.48;
      for (let i = 0; i < crownCount; i++) {
        const angle = (i / crownCount) * Math.PI * 2 + (nextRand() - 0.5) * 0.28;
        const radial = (1.6 + nextRand() * 3.4) * (0.7 + strength * 0.45);
        const loft = (isEntry ? 3.2 : 2.6) + nextRand() * (isEntry ? 4.8 : 3.6);
        spawnDrop(
          x + Math.cos(angle) * 0.35,
          0.56 + nextRand() * 0.12,
          z + Math.sin(angle) * 0.35,
          birdVx * carry + Math.cos(angle) * radial,
          loft * (0.65 + strength * 0.45),
          birdVz * carry + Math.sin(angle) * radial,
          0.7 + nextRand() * 0.55,
          1.1 + nextRand() * 0.8,
        );
      }
      // Central Worthington rebound jet on entry (narrower, taller column).
      if (isEntry) {
        const jetCount = Math.round(12 + strength * 10);
        for (let i = 0; i < jetCount; i++) {
          const angle = nextRand() * Math.PI * 2;
          const spread = 0.4 + nextRand() * 1.1;
          spawnDrop(
            x + Math.cos(angle) * 0.18,
            0.55,
            z + Math.sin(angle) * 0.18,
            birdVx * 0.18 + Math.cos(angle) * spread,
            (5.4 + nextRand() * 4.2) * (0.65 + strength * 0.45),
            birdVz * 0.18 + Math.sin(angle) * spread,
            0.85 + nextRand() * 0.45,
            0.75 + nextRand() * 0.4,
          );
        }
      }
    },
    // Continuous mist kicked up while skimming close to the water or shedding
    // droplets off wet wings right after resurfacing.
    emitTrail(
      x: number, y: number, z: number,
      birdVx: number, birdVy: number, birdVz: number,
      sideX: number, sideZ: number,
      wingspan: number, count: number, fromSurface: boolean,
    ) {
      for (let i = 0; i < count; i++) {
        const span = (nextRand() - 0.5) * wingspan * 0.85;
        const sideKick = Math.sign(span || 1) * (0.5 + nextRand() * 1.1);
        spawnDrop(
          x + sideX * span,
          fromSurface ? 0.55 + nextRand() * 0.1 : y + (nextRand() - 0.5) * 0.25,
          z + sideZ * span,
          birdVx * (fromSurface ? 0.22 : 0.45) + sideX * sideKick,
          fromSurface ? 1.4 + nextRand() * 2.1 : birdVy * 0.35 + (nextRand() - 0.3) * 1.2,
          birdVz * (fromSurface ? 0.22 : 0.45) + sideZ * sideKick,
          0.42 + nextRand() * 0.35,
          1.4 + nextRand() * 0.9,
        );
      }
    },
    reset() {
      age.fill(10);
      spray.visible = false;
    },
    update(dt: number) {
      let count = 0;
      for (let i = 0; i < MAX_DROPS; i++) {
        if (age[i] >= life[i]) continue;
        age[i] += dt;
        if (age[i] >= life[i]) continue;
        const damp = Math.exp(-drag[i] * dt);
        vx[i] *= damp;
        vz[i] *= damp;
        vy[i] = vy[i] * damp - 9.81 * dt;
        px[i] += vx[i] * dt;
        py[i] += vy[i] * dt;
        pz[i] += vz[i] * dt;
        if (py[i] <= 0.5) {
          age[i] = life[i];
          continue;
        }
        positions.setXYZ(count++, px[i], py[i], pz[i]);
      }
      spray.visible = count > 0;
      if (count) {
        geometry.setDrawRange(0, count);
        positions.needsUpdate = true;
      }
    },
  };
}
