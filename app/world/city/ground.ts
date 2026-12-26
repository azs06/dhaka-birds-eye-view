import * as THREE from "three";
import { seededRandom, smoothRange } from "../../lib/math";
import { coordinatesToWorld } from "../geo";
import { AREA_LANDMARKS } from "../landmark-data";
import { shoreUniforms } from "../shore-field";
import { dhakaUrbanFabric } from "../urban-fabric";
import type { CityContext } from "./context";

/** Bare earth: soft patches of clay, dust and worn brick, with pebbles and leaf litter. Tiles. */
function makeEarthTexture() {
  const canvas = document.createElement("canvas");
  const size = canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const random = seededRandom(20_611);
  context.fillStyle = "#9d8d78";
  context.fillRect(0, 0, size, size);
  const blob = (color: string, radius: number, alpha: number) => {
    const x = random() * size;
    const y = random() * size;
    const stretch = 0.55 + random() * 0.45;
    const angle = random() * Math.PI;
    // Drawn again across each edge it crosses, so the tile has no seam.
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        if (x + dx < -radius || x + dx > size + radius || y + dy < -radius || y + dy > size + radius) continue;
        context.save();
        context.translate(x + dx, y + dy);
        context.rotate(angle);
        context.scale(1, stretch);
        const fade = context.createRadialGradient(0, 0, 0, 0, 0, radius);
        fade.addColorStop(0, color);
        fade.addColorStop(0.55, color);
        fade.addColorStop(1, `${color}00`);
        context.globalAlpha = alpha;
        context.fillStyle = fade;
        context.fillRect(-radius, -radius, radius * 2, radius * 2);
        context.restore();
      }
    }
  };
  const patches = ["#ab9a82", "#8f7e69", "#a58c74", "#9a907f", "#b3a38b", "#967763"];
  for (let i = 0; i < 150; i++) blob(patches[i % patches.length], 18 + random() * 54, 0.2 + random() * 0.25);
  for (let i = 0; i < 520; i++) blob(patches[Math.floor(random() * patches.length)], 3 + random() * 9, 0.2 + random() * 0.3);
  for (let i = 0; i < 2_600; i++) {
    const roll = random();
    context.fillStyle = roll < 0.4 ? "rgba(214,192,158,.4)" : roll < 0.8 ? "rgba(104,82,60,.3)" : "rgba(122,116,62,.35)";
    const grain = 0.8 + random() * 1.5;
    context.fillRect(random() * size, random() * size, grain, grain);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(136, 136);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Grass is grown in the shader, in world space, so it never repeats: loose
// patches among the buildings, a green belt along every bank, meadow at the fringe.
function growGrass(material: THREE.MeshStandardMaterial) {
  const random = seededRandom(7_331);
  const noise = new THREE.DataTexture(Uint8Array.from({ length: 256 * 256 }, () => random() * 256), 256, 256, THREE.RedFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  material.addEventListener("dispose", () => noise.dispose());
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shoreUniforms, { uGroundNoise: { value: noise } });
    shader.vertexShader = "varying vec2 vGroundPoint;\n" + shader.vertexShader.replace("#include <project_vertex>", `
      #include <project_vertex>
      vGroundPoint = (modelMatrix * vec4(transformed, 1.)).xz;`);
    shader.fragmentShader = `
      varying vec2 vGroundPoint;
      uniform sampler2D uShoreFar;
      uniform vec4 uShoreFarRect;
      uniform sampler2D uGroundNoise;
      // Value noise with one random value per unit of p, eased between them.
      float groundNoise(vec2 p) {
        vec2 i = floor(p), f = p - i;
        return textureLod(uGroundNoise, (i + f*f*(3.-2.*f) + .5) / 256., 0.).r;
      }
    ` + shader.fragmentShader.replace("#include <map_fragment>", `
      #ifdef USE_MAP
        vec2 g = vGroundPoint;
        float far = smoothstep(.4, 3., length(fwidth(g)));
        // The same earth again, turned and larger, hides the repeat of the tile.
        vec3 earth = mix(texture2D(map, vMapUv).rgb, texture2D(map, mat2(.8,.6,-.6,.8)*vMapUv*.37).rgb, .45);
        float broad = groundNoise(g/170.), middle = groundNoise(g/38. + 7.), small = groundNoise(g/8.5 + 31.);
        earth *= .9 + .2*broad;
        vec2 shoreUv = (g - uShoreFarRect.xy) * uShoreFarRect.z;
        float bank = uShoreFarRect.w * (1.-smoothstep(.36,.44,max(abs(shoreUv.x),abs(shoreUv.y))))
                   * (1.-smoothstep(.12,.55,texture2D(uShoreFar, shoreUv+.5).r));
        // vColor.g carries how far out of town this is.
        float fringe = clamp((vColor.g-1.)/.26, 0., 1.);
        float cover = .3*broad + .46*middle + .24*small + .3*bank + .34*fringe + .07;
        float tufts = mix(groundNoise(g*1.7), .5, far);
        float grass = smoothstep(.47, .66, cover + .16*(tufts-.5));
        vec3 blades = mix(vec3(.115,.215,.052), vec3(.235,.335,.09), .55*small + .45*tufts);
        blades = mix(blades, vec3(.33,.31,.13), .3*smoothstep(.45,.85,groundNoise(g/60.+90.)));
        diffuseColor.rgb *= mix(earth, blades, grass*.9);
      #endif
    `).replace("#include <color_fragment>", "");
  };
}

export function addGround(city: CityContext) {
  const { scene } = city;

  // Beyond the districts the ground is field and wetland: a coarse vertex
  // tint tells the shader where no district claims it.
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
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: makeEarthTexture(),
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: 4,
    polygonOffsetUnits: 4,
  });
  growGrass(material);
  const ground = new THREE.Mesh(groundGeometry, material);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  // Drawn after the city, so the ground hidden behind it is never shaded.
  ground.renderOrder = 1;
  scene.add(ground);
}
