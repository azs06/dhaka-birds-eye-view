import * as THREE from "three";
import { smoothRange } from "../lib/math";
import { waterSky } from "../world/water";
import { CLOUD_SHADOW } from "./cloud-shadows";

// Integrate a shallow density layer along the visible portion of each sightline.
// Using the opaque surface as the endpoint keeps rooftops above the mist clear.
const mist = { x: 0, y: 0, z: 0 };
for (const lib of [THREE.ShaderLib.standard, THREE.ShaderLib.physical]) {
  lib.uniforms.bevMorningMist = { value: mist };
}
if (!THREE.ShaderChunk.fog_pars_fragment.includes("bevMorningMist")) {
  THREE.ShaderChunk.fog_pars_fragment += "\nuniform vec3 bevMorningMist;\n";
  THREE.ShaderChunk.fog_fragment += /* glsl */ `
    #if defined(USE_FOG) && defined(STANDARD)
      if (bevMorningMist.z > .001 && !isOrthographic) {
        vec3 delta = -vViewPosition * mat3(viewMatrix);
        float path = length(delta);
        float slope = abs(delta.y);
        float low = max(0., cameraPosition.y + min(0., delta.y));
        float depth = exp(-low/38.) * path * (1.-exp(-max(.1,slope)/38.)) * 38./max(.1,slope);
        vec2 q = (cameraPosition.xz + delta.xz*.84 + bevMorningMist.xy)*.009;
        float mistPatch = .78 + .22*sin(q.x+sin(q.y))*sin(q.y*.7+sin(q.x*.6));
        float amount = (1.-exp(-depth*.0027))*mistPatch*bevMorningMist.z;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor,vec3(1.,.89,.79),.37), amount);
      }
    #endif
  `;
}

// A single additive pass over the finished frame. Only bright pixels contribute,
// so dark streets and the HTML controls stay crisp.
function addBloom(scene: THREE.Scene) {
  let frame = new THREE.FramebufferTexture(1, 1);
  const material = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    uniforms: { image: { value: frame }, pixel: { value: new THREE.Vector2() }, strength: { value: 0 } },
    vertexShader: `void main(){ gl_Position = vec4(position.xy,0.,1.); }`,
    fragmentShader: `
      uniform sampler2D image;
      uniform vec2 pixel;
      uniform float strength;
      vec3 bright(vec2 offset) {
        vec3 c = texture2D(image, (gl_FragCoord.xy + offset)*pixel).rgb;
        return c*smoothstep(.56,.92,dot(c,vec3(.3,.59,.11)));
      }
      void main() {
        vec3 halo = vec3(0.);
        for (int i=0; i<8; i++) {
          float a = float(i)*.785398;
          vec2 d = vec2(cos(a),sin(a));
          halo += bright(d*1.65) + .54*bright(d*4.5);
        }
        gl_FragColor = vec4(halo*.081,strength);
      }`,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  screen.name = "Night bloom";
  screen.frustumCulled = false;
  screen.renderOrder = 100000;
  screen.onBeforeRender = renderer => {
    const { width, height } = renderer.domElement;
    if (frame.image.width !== width || frame.image.height !== height) {
      frame.dispose();
      frame = new THREE.FramebufferTexture(width, height);
      frame.minFilter = frame.magFilter = THREE.LinearFilter;
      material.uniforms.image.value = frame;
      material.uniforms.pixel.value.set(1 / width, 1 / height);
    }
    renderer.copyFramebufferToTexture(frame);
  };
  material.addEventListener("dispose", () => frame.dispose());
  scene.add(screen);
  return screen;
}

export function createCinema(scene: THREE.Scene, lite: boolean) {
  const bloom = lite ? null : addBloom(scene);
  // Tapered light volumes start at gaps along the edges of the visible clouds.
  // Depth testing lets the skyline occlude the shafts without a depth prepass.
  const rays = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(28, 150, 1, 32, 1, true),
    new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { intensity: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        varying float softness;
        void main(){
          vUv = uv;
          vec4 world = modelMatrix*instanceMatrix*vec4(position,1.);
          vec3 radial = normalize(mat3(instanceMatrix)*vec3(position.x,0.,position.z));
          vec3 view = cameraPosition-world.xyz;
          float edge = max(0.,dot(radial,normalize(view)));
          float range = length(cameraPosition-instanceMatrix[3].xyz);
          softness = edge*edge*(1.-smoothstep(1400.,2250.,range));
          gl_Position = projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying float softness;
        uniform float intensity;
        void main(){
          float fade = smoothstep(0.,.38,vUv.y)*(1.-smoothstep(.8,1.,vUv.y));
          float streaks = .66+.19*sin(vUv.x*31.416)+.15*sin(vUv.x*69.115);
          gl_FragColor = vec4(1.,.84,.58,fade*streaks*intensity*softness);
        }`,
    }), lite ? 6 : 18,
  );
  rays.name = "Sun shafts";
  rays.frustumCulled = false;
  scene.add(rays);
  const transform = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0), sun = new THREE.Vector3();
  return (camera: THREE.Camera, iso: boolean, flying: boolean) => {
    const { x, y, z, w } = waterSky.uWaterSun.value;
    mist.x = CLOUD_SHADOW.x * .2;
    mist.y = CLOUD_SHADOW.y * .2;
    mist.z = smoothRange(x, 0, .3) * smoothRange(y, -.095, .015) * (1 - smoothRange(y, .06, .35));
    if (bloom) {
      bloom.material.uniforms.strength.value = .32 * (1 - smoothRange(waterSky.uWaterDay.value, .02, .38));
      bloom.visible = flying && bloom.material.uniforms.strength.value > .005;
    }
    rays.visible = !iso && y > .04 && camera.position.y < 720 && w > .15;
    if (!rays.visible) return;
    sun.set(x, y, z);
    transform.quaternion.setFromUnitVectors(up, sun);
    rays.material.uniforms.intensity.value = .115 * w * smoothRange(y, .04, .18)
      * (1 - smoothRange(camera.position.y, 470, 720)) * (1 - waterSky.uWaterRain.value);
    let count = 0;
    for (const cloud of scene.userData.clouds as THREE.Group[]) {
      if (!cloud.visible) continue;
      const length = Math.min(1800, cloud.position.y / y);
      transform.position.copy(cloud.position).addScaledVector(sun, -length / 2);
      transform.position.x += 65 * cloud.scale.x;
      transform.scale.set(1, length, 1);
      transform.updateMatrix();
      rays.setMatrixAt(count++, transform.matrix);
      if (count === rays.instanceMatrix.count) break;
    }
    rays.count = count;
    rays.instanceMatrix.needsUpdate = count > 0;
    rays.visible = count > 0;
  };
}
