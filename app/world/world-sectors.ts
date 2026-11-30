import * as THREE from "three";

/**
 * Hierarchical culling for the static world.
 *
 * three tests every visible mesh against the frustum on its own and walks
 * every object of the scene to get there, so a city of a few thousand static
 * objects cost a visit and a sphere test each, every frame, wherever the
 * camera looked. A sector is a compact patch of the world (one OSM map cell,
 * one landmark, one district tile) gathered under a wrapper Group: when the
 * patch is out of view the culler hides the wrapper, and the renderer skips
 * the whole subtree with a single test.
 *
 * The wrapper's `visible` belongs to the culler alone. Everything that hides
 * world objects for its own reasons (the map reveal, tile detail, weather)
 * writes to the objects inside it, so the culler never un-hides them.
 */
export type WorldSector = {
  /** Culler-owned wrapper; sits at the origin with an identity transform. */
  object: THREE.Group;
  /** World-space bounding sphere of everything the sector draws. */
  center: THREE.Vector3;
  radius: number;
  /** True when anything in the sector casts a shadow. */
  castsShadow: boolean;
  /** Horizontal reach of the sector's shadows at the lowest light covered. */
  shadowReach: number;
  /** Index in its scene's sector list, or -1 when not registered. */
  slot: number;
};

// The lowest key-light elevation the shadow margin covers when the frame loop
// cannot say whether this frame redraws the shadow map. The light sinks to
// about 4° in the last minutes of daylight (weather-vfx.ts lerps the sun
// toward a raised moon direction as the day fades); covering that would add
// over 30 times a caster's height to its sector, so the margin stops at 8°,
// where the sun key is at full strength, and the frame loop is asked to pass
// the shadow-pass flag instead, which makes the margin unnecessary.
const SHADOW_MARGIN_LIGHT_ELEVATION = THREE.MathUtils.degToRad(8);
// A metre of slack for float rounding between the sector sphere and the
// renderer's own per-mesh tests.
const SECTOR_PAD = 1;

const sectorLists = new WeakMap<THREE.Scene, WorldSector[]>();

export function createWorldSector(name: string): WorldSector {
  const object = new THREE.Group();
  object.name = name;
  return { object, center: new THREE.Vector3(), radius: 0, castsShadow: false, shadowReach: 0, slot: -1 };
}

const fitBox = new THREE.Box3();
const fitSphere = new THREE.Sphere();
const fitMatrix = new THREE.Matrix4();
const fitInstance = new THREE.Sphere();
const fitInstances = new THREE.Sphere();

function expandFitBox(sphere: THREE.Sphere, matrix: THREE.Matrix4) {
  fitSphere.copy(sphere).applyMatrix4(matrix);
  const { center, radius } = fitSphere;
  fitBox.min.set(
    Math.min(fitBox.min.x, center.x - radius),
    Math.min(fitBox.min.y, center.y - radius),
    Math.min(fitBox.min.z, center.z - radius),
  );
  fitBox.max.set(
    Math.max(fitBox.max.x, center.x + radius),
    Math.max(fitBox.max.y, center.y + radius),
    Math.max(fitBox.max.z, center.z + radius),
  );
}

/**
 * Bound the sector from what it actually draws, in world space. The sphere
 * encloses the world bounding sphere the renderer tests for each mesh inside,
 * so a mesh the renderer would draw never sits in a hidden sector. Call
 * again whenever the sector's contents change. Sprites (labels) are not
 * bounded and belong outside sectors.
 */
export function fitWorldSector(sector: WorldSector) {
  sector.object.updateMatrixWorld(true);
  fitBox.makeEmpty();
  let castsShadow = false;
  sector.object.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
    if (object.castShadow) castsShadow = true;
    const geometry = object.geometry as THREE.BufferGeometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere!;
    if (object instanceof THREE.InstancedMesh) {
      // The renderer culls an InstancedMesh by `boundingSphere`, grown one
      // instance at a time with Sphere.union (looser than the instances
      // themselves) over the instances live when it first computes it. Grow
      // the same sphere here with every instance live now: union only ever
      // grows, so it encloses whatever the renderer computes from these
      // instances, as well as a sphere it has already cached.
      const matrices = object.instanceMatrix.array;
      fitInstances.makeEmpty();
      for (let index = 0; index < object.count; index++) {
        fitInstance.copy(sphere).applyMatrix4(fitMatrix.fromArray(matrices, index * 16));
        fitInstances.union(fitInstance);
      }
      if (!fitInstances.isEmpty()) expandFitBox(fitInstances, object.matrixWorld);
      if (object.boundingSphere) expandFitBox(object.boundingSphere, object.matrixWorld);
    } else {
      expandFitBox(sphere, object.matrixWorld);
    }
  });
  if (fitBox.isEmpty()) {
    sector.center.set(0, 0, 0);
    sector.radius = 0;
  } else {
    fitBox.getCenter(sector.center);
    sector.radius = fitBox.min.distanceTo(fitBox.max) / 2 + SECTOR_PAD;
  }
  sector.castsShadow = castsShadow;
  sector.shadowReach = castsShadow ? Math.max(0, fitBox.max.y) / Math.tan(SHADOW_MARGIN_LIGHT_ELEVATION) : 0;
}

const cullFrustum = new THREE.Frustum();
const cullViewInverse = new THREE.Matrix4();
const cullViewProjection = new THREE.Matrix4();
const cullSphere = new THREE.Sphere();

/**
 * `shadowPass` says whether the renderer redraws the shadow map this frame.
 * The map is cached between passes, so only a pass frame needs shadow
 * casters present: on those frames every casting sector stays shown and the
 * map is drawn exactly as before; on other frames casters are culled like
 * everything else and keep their shadows from the cached map. Left undefined,
 * casting sectors are culled with their spheres grown by their shadow reach.
 */
function cullSectors(sectors: WorldSector[], camera: THREE.Camera, shadowPass: boolean | undefined) {
  // The renderer refreshes camera.matrixWorldInverse only inside render(), so
  // derive this frame's view from the camera's own world matrix.
  camera.updateWorldMatrix(true, false);
  cullViewInverse.copy(camera.matrixWorld).invert();
  cullViewProjection.multiplyMatrices(camera.projectionMatrix, cullViewInverse);
  cullFrustum.setFromProjectionMatrix(cullViewProjection, THREE.WebGLCoordinateSystem, camera.reversedDepth);
  const growForShadows = shadowPass === undefined;
  for (let index = 0; index < sectors.length; index++) {
    const sector = sectors[index];
    if (sector.castsShadow && shadowPass === true) {
      sector.object.visible = true;
      continue;
    }
    cullSphere.center.copy(sector.center);
    cullSphere.radius = sector.radius + (growForShadows ? sector.shadowReach : 0);
    sector.object.visible = cullFrustum.intersectsSphere(cullSphere);
  }
}

function sectorListFor(scene: THREE.Scene) {
  let sectors = sectorLists.get(scene);
  if (!sectors) {
    const list: WorldSector[] = [];
    sectors = list;
    sectorLists.set(scene, list);
    // The frame loop calls this once per rendered frame, immediately before
    // renderer.render(scene, camera), with the camera about to be rendered.
    scene.userData.cullWorldSectors = (camera: THREE.Camera, shadowPass?: boolean) => cullSectors(list, camera, shadowPass);
  }
  return sectors;
}

/** The scene's registered sectors: a live list, for reading only. */
export function registeredWorldSectors(scene: THREE.Scene): readonly WorldSector[] {
  return sectorLists.get(scene) ?? [];
}

/** Start culling a fitted sector. Registering a registered sector does nothing. */
export function registerWorldSector(scene: THREE.Scene, sector: WorldSector) {
  if (sector.slot >= 0) return;
  const sectors = sectorListFor(scene);
  sector.slot = sectors.length;
  sectors.push(sector);
}

/**
 * Stop culling a sector and show its wrapper again, so it draws as before if
 * it is ever attached without being registered.
 */
export function unregisterWorldSector(scene: THREE.Scene, sector: WorldSector) {
  if (sector.slot < 0) return;
  const sectors = sectorListFor(scene);
  const last = sectors.pop()!;
  if (last !== sector) {
    sectors[sector.slot] = last;
    last.slot = sector.slot;
  }
  sector.slot = -1;
  sector.object.visible = true;
}
