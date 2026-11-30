import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import type { ProceduralDistrictTile } from "../world/procedural-districts";

// Pieces of the one-off scene setup that close over nothing but their
// arguments. useFlightScene calls each at the point its statements used to run.

export function createFlightRenderer(mount: HTMLDivElement, lowPowerDevice: boolean) {
  // Phones pay for MSAA and a 2048² shadow map in both fill rate and memory, and
  // they are exactly the devices that cannot afford either. Detect them once.
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPowerDevice, powerPreference: "high-performance" });
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPowerDevice ? 1.25 : 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The city never moves and the sun steps only every 30s, so re-rendering ~2M
  // triangles into the shadow map at 60Hz buys almost nothing. It is not fully
  // static though — the crow casts a shadow and district tiles stream in and
  // out of visibility — so refresh on demand plus a low steady cadence rather
  // than freezing it outright.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  // With checks on, the first draw with each program waits on the driver for
  // its link status and info logs. Shaders here are fixed source, so only
  // development builds pay for reporting a broken one.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  mount.appendChild(renderer.domElement);
  return renderer;
}

export function createHazedSky() {
  const sky = new Sky();
  // Keep the complete sky cube inside the camera's far plane. It follows the
  // camera below, so the bird can never reach or leave its finite bounds.
  sky.scale.setScalar(8_000);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 5.8;
  skyUniforms.rayleigh.value = 3.15;
  skyUniforms.mieCoefficient.value = 0.0035;
  skyUniforms.mieDirectionalG.value = 0.84;
  // The sky cube scale and camera-follow below preserve the clipping fix;
  // live weather applies the solar vector and atmosphere after setup.
  skyUniforms.sunPosition.value.set(0, 1, 0);
  // The Preetham dome ignores scene fog, so the hazed ground met it in a hard
  // line under a near-white noon sky. Blend the dome into the fog colour at
  // the horizon (at the stage standard materials apply fog) and wash the
  // rest of it part-way, so the sky reads as pale haze over the city.
  skyUniforms.bevHazeColor = { value: new THREE.Color(0xc5ccd2).convertLinearToSRGB() };
  skyUniforms.bevHazeAmount = { value: 0.5 };
  sky.material.fragmentShader = sky.material.fragmentShader
    .replace(
      "void main() {",
      `uniform vec3 bevHazeColor;
uniform float bevHazeAmount;
void main() {`,
    )
    .replace(
      "#include <colorspace_fragment>",
      `#include <colorspace_fragment>
  float bevHorizon = 1.0 - smoothstep( -0.01, 0.34, normalize( vWorldPosition - cameraPosition ).y );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, bevHazeColor, clamp( bevHazeAmount + ( 1.0 - bevHazeAmount ) * bevHorizon * bevHorizon, 0.0, 1.0 ) );`,
    );
  return sky;
}

export function addFlightLights(scene: THREE.Scene, lowPowerDevice: boolean) {
  // The scene root never moves. Left auto-updating, it recomposes its matrix
  // every frame and that forces a world-matrix multiply on every one of the
  // city's thousands of objects, frozen or not. With it frozen, only objects
  // that still auto-update (the bird, clouds, trains, labels, lights, sky)
  // re-derive themselves and their own children.
  scene.updateMatrix();
  scene.matrixAutoUpdate = false;
  const hemisphere = new THREE.HemisphereLight(0xf1efe9, 0x7a7064, 1.8);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xffd6a0, 3.35);
  sun.position.set(-1_200, 1_950, 840);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowPowerDevice ? 1024 : 2048, lowPowerDevice ? 1024 : 2048);
  sun.shadow.camera.left = -3400;
  sun.shadow.camera.right = 3400;
  sun.shadow.camera.top = 3800;
  sun.shadow.camera.bottom = -3800;
  sun.shadow.camera.near = 200;
  sun.shadow.camera.far = 8_000;
  // Shadow texels span ~3.5 m across the city box; bias and normalBias need
  // to match that scale to avoid striped self-shadow acne on roofs and domes.
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.75;
  scene.add(sun);
  const skyFill = new THREE.DirectionalLight(0xb6c7d6, 0.48);
  skyFill.position.set(500, 260, -600);
  scene.add(skyFill);
  return { hemisphere, sun, skyFill };
}

export function createIsoAltitudePin(scene: THREE.Scene) {
  // Subtle rooftop/street drop-pin for ISOMETRIC flight: parallel projection
  // removes perspective size cues, so a hairline stem and shadow ring on the
  // roof or road directly beneath the bird make height and landing clear.
  const isoPinGroup = new THREE.Group();
  isoPinGroup.name = "IsometricAltitudePin";
  isoPinGroup.visible = false;
  const isoStemPositions = new Float32Array([0, 0, 0, 0, 1, 0]);
  const isoStemGeometry = new THREE.BufferGeometry();
  isoStemGeometry.setAttribute("position", new THREE.BufferAttribute(isoStemPositions, 3));
  const isoStemLine = new THREE.Line(
    isoStemGeometry,
    new THREE.LineBasicMaterial({ color: 0xf6f0e1, transparent: true, opacity: 0.42, depthWrite: false, fog: false, toneMapped: false }),
  );
  isoStemLine.frustumCulled = false;
  const isoShadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.6, 24),
    new THREE.MeshBasicMaterial({ color: 0x2a2320, transparent: true, opacity: 0.28, depthWrite: false, fog: false, toneMapped: false }),
  );
  isoShadowDisc.rotation.x = -Math.PI / 2;
  const isoShadowRing = new THREE.Mesh(
    new THREE.RingGeometry(2.5, 3.6, 28),
    new THREE.MeshBasicMaterial({ color: 0xf6f0e1, side: THREE.DoubleSide, transparent: true, opacity: 0.68, depthWrite: false, fog: false, toneMapped: false }),
  );
  isoShadowRing.rotation.x = -Math.PI / 2;
  isoShadowRing.position.y = 0.04;
  isoPinGroup.add(isoStemLine, isoShadowDisc, isoShadowRing);
  scene.add(isoPinGroup);
  return { isoPinGroup, isoShadowDisc, isoShadowRing, isoStemPositions, isoStemGeometry };
}

export function createToonRamp() {
  // Four tone steps instead of the default two: enough to model the round of
  // the body and the layering of the wing on a bird that is nearly black.
  const crowToonRamp = new THREE.DataTexture(new Uint8Array([96, 150, 205, 255]), 4, 1, THREE.RedFormat);
  crowToonRamp.minFilter = THREE.NearestFilter;
  crowToonRamp.magFilter = THREE.NearestFilter;
  crowToonRamp.needsUpdate = true;
  return crowToonRamp;
}

export function releaseSceneResources(scene: THREE.Scene) {
  // Materials hold GPU textures (canvas ground, sprite labels, window atlases)
  // that survive material.dispose() unless released explicitly, and Sprites are
  // not Meshes so the old Mesh-only walk skipped every label in the scene.
  const releaseMaterial = (material: THREE.Material) => {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) value.dispose();
    }
    material.dispose();
  };
  // Detached district tiles still own GPU resources: reattach them so the
  // walk below releases those too.
  for (const tile of (scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined) ?? []) scene.add(tile.sector.object);
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
      object.geometry.dispose();
    }
    const material = (object as Partial<THREE.Mesh>).material;
    if (!material) return;
    if (Array.isArray(material)) material.forEach(releaseMaterial);
    else releaseMaterial(material);
  });
}
