import * as THREE from "three";
import { registeredWorldSectors, type WorldSector } from "./world-sectors";

/**
 * Uploads the vertex and instance buffers of world sectors near the bird
 * before the camera turns toward them.
 *
 * three uploads a geometry's attributes (and an InstancedMesh's instance
 * matrices and colours) the first time the renderer visits the object in
 * view: WebGLObjects.update, called from projectObject for every visible,
 * unculled mesh. Attached sectors the camera has not faced yet (the far
 * ring's buildings, map cells and landmarks off to the side, tiles that
 * joined since the last shadow pass) so paid for all of it on the frame a
 * turn first showed them.
 *
 * Buffers are keyed by the attribute object, not by the object or program
 * drawing it, so a stand-in that shares the real geometry and instance
 * attributes uploads exactly the buffers the real draw would, and the real
 * draw then finds them current. The stand-ins live in a scene of their own
 * with an invisible material: projectObject runs WebGLObjects.update before
 * it checks `material.visible`, so they upload and are never added to a draw
 * list. Nothing is drawn or cleared, no program is compiled, the main
 * scene's lights, shadow map and render target are untouched, and
 * `renderer.info` is left as the last real render set it.
 *
 * Not covered: vertex array objects and index buffers are set up per
 * (geometry, program, InstancedMesh) on the real draw, which still does that
 * small part itself.
 */

// The 60 fps slot the slice pacer also fits background work into, the
// margin kept clear before the next frame, and the per-frame ceiling. The
// slower title, paused and unfocused cadences hand out a tenth of their
// longer slot, up to SLOW_FRAME_MAX_WARM_MS.
const FRAME_SLOT_MS = 1000 / 60;
const FRAME_MARGIN_MS = 5;
const MAX_WARM_MS = 1.5;
const SLOW_FRAME_MAX_WARM_MS = 8;
const SLOW_FRAME_MAX_SLOT_MS = 250;
const MIN_WARM_MS = 0.5;
// A display-paced frame this much later than the display's period counts
// as late; after one, warming sits out this long (a few frames). The frame
// after a shadow pass is expected to arrive late and does not count.
const FRAME_LATE_MS = 1.5;
const LATE_HOLD_MS = 100;
const FRAME_PERIOD_WINDOW = 60;
// Sectors whose nearest edge is within this of the bird are warmed, nearest
// first: the far ring of district tiles ends at ~3.24 km.
const WARM_RADIUS = 3_300;
const QUEUE_REFRESH_MS = 250;
// Starting guesses for the cost model, refined from measured warm-ups. The
// measured copy can look cheaper than the upload really is (the driver
// finishes it later), so the rate has a floor and a frame a byte ceiling.
const RENDER_OVERHEAD_MS = 0.15;
const INITIAL_MS_PER_KB = 0.01;
const MIN_MS_PER_KB = 0.002;
const MAX_BYTES_PER_FRAME = 1.5 * 1024 * 1024;
// Sectors left waiting for a roomier frame are looked past for smaller work,
// this many per frame at most: walking a sector is not free either.
const MAX_WAITING_SECTORS_PER_FRAME = 4;

// Sectors whose visible contents have all been uploaded. Shared by every
// warmer, as buffers belong to the one renderer the world is drawn with.
const warmSectors = new WeakSet<WorldSector>();

/** Call when a sector shows objects it did not before (a tile's trees). */
export function forgetSectorUploads(sector: WorldSector) {
  warmSectors.delete(sector);
}

type Pending = { object: THREE.Mesh | THREE.Line | THREE.Points; bytes: number; buffers: object[] };

function bufferOf(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  return (attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? (attribute as THREE.InterleavedBufferAttribute).data
    : attribute as THREE.BufferAttribute;
}

export type SectorUploadWarmer = ReturnType<typeof createSectorUploadWarmer>;

export function createSectorUploadWarmer(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  const standInScene = new THREE.Scene();
  standInScene.matrixWorldAutoUpdate = false;
  // Required by render(); nothing is drawn with it.
  const camera = new THREE.OrthographicCamera();
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const emptyGeometry = new THREE.BufferGeometry();
  const meshes: THREE.Mesh[] = [];
  const instanced: THREE.InstancedMesh[] = [];
  const ownMatrices = new WeakMap<THREE.InstancedMesh, THREE.InstancedBufferAttribute>();
  // Uploaded through here; buffers a real draw uploaded are not known, so
  // the cost model overestimates and stays on the safe side.
  const uploaded = new WeakSet<object>();
  const warmedObjects = new WeakSet<object>();
  let queue: WorldSector[] = [];
  let nextRefreshAt = 0;
  let msPerKb = INITIAL_MS_PER_KB;
  let lastFrameAt: number | null = null;
  // Display-paced frames only: the window resets whenever the loop leaves
  // that cadence, so the gap across take-off is not read as a late frame.
  let pacedFrameAt: number | null = null;
  const intervals = new Array<number>(FRAME_PERIOD_WINDOW).fill(FRAME_SLOT_MS);
  let intervalCursor = 0;
  let holdUntil = -Infinity;
  let afterShadowPass = false;
  let uploadedBytes = 0;

  const standIn = <T extends THREE.Mesh>(pool: T[], index: number, create: () => T) => {
    let object = pool[index];
    if (!object) {
      object = create();
      object.frustumCulled = false;
      object.matrixAutoUpdate = false;
      pool[index] = object;
      standInScene.add(object);
    }
    object.visible = true;
    return object;
  };

  const distanceTo = (sector: WorldSector, x: number, z: number) =>
    Math.max(0, Math.hypot(sector.center.x - x, sector.center.z - z) - sector.radius);

  const refreshQueue = (x: number, z: number) => {
    queue = registeredWorldSectors(scene)
      .filter((sector) => !warmSectors.has(sector) && distanceTo(sector, x, z) < WARM_RADIUS)
      .sort((a, b) => distanceTo(a, x, z) - distanceTo(b, x, z));
  };

  // The sector wrapper's own `visible` is the culler's; everything above it
  // (the map root before reveal) must be shown for its contents to draw.
  const attachedAndShown = (sector: WorldSector) => {
    if (sector.slot < 0) return false;
    for (let parent = sector.object.parent; parent; parent = parent.parent) {
      if (!parent.visible) return false;
      if (parent === scene) return true;
    }
    return false;
  };

  // What the renderer would upload when it first visits this sector in view.
  const pendingIn = (sector: WorldSector) => {
    const pending: Pending[] = [];
    const stack = [...sector.object.children];
    while (stack.length > 0) {
      const object = stack.pop()!;
      if (!object.visible) continue;
      for (const child of object.children) stack.push(child);
      if (!((object as THREE.Mesh).isMesh || (object as THREE.Line).isLine || (object as THREE.Points).isPoints)) continue;
      const drawable = object as THREE.Mesh | THREE.Line | THREE.Points;
      const mesh = object as THREE.InstancedMesh;
      // An InstancedMesh brings its own instance buffers; plain objects
      // sharing a geometry upload it once.
      const key = mesh.isInstancedMesh ? mesh : drawable.geometry;
      if (warmedObjects.has(key)) continue;
      const attributes: (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[] = Object.values(drawable.geometry.attributes);
      if (mesh.isInstancedMesh) {
        attributes.push(mesh.instanceMatrix);
        if (mesh.instanceColor) attributes.push(mesh.instanceColor);
      }
      let bytes = 0;
      const buffers: object[] = [];
      for (const attribute of attributes) {
        const buffer = bufferOf(attribute);
        if (uploaded.has(buffer) || buffers.includes(buffer) || !buffer.array) continue;
        buffers.push(buffer);
        bytes += buffer.array.byteLength;
      }
      pending.push({ object: drawable, bytes, buffers });
    }
    return pending;
  };

  const upload = (batch: Pending[]) => {
    let meshCount = 0;
    let instancedCount = 0;
    for (const { object } of batch) {
      const source = object as THREE.InstancedMesh;
      if (source.isInstancedMesh) {
        const proxy = standIn(instanced, instancedCount++, () => {
          const created = new THREE.InstancedMesh(emptyGeometry, hidden, 0);
          ownMatrices.set(created, created.instanceMatrix);
          return created;
        });
        proxy.geometry = source.geometry;
        proxy.instanceMatrix = source.instanceMatrix;
        proxy.instanceColor = source.instanceColor;
      } else {
        // Lines and points upload through WebGLObjects.update exactly as a
        // mesh does; only the geometry is read.
        standIn(meshes, meshCount++, () => new THREE.Mesh(emptyGeometry, hidden)).geometry = object.geometry;
      }
    }
    const autoClear = renderer.autoClear;
    const autoReset = renderer.info.autoReset;
    const sortObjects = renderer.sortObjects;
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    renderer.sortObjects = false;
    try {
      renderer.render(standInScene, camera);
    } finally {
      renderer.autoClear = autoClear;
      renderer.info.autoReset = autoReset;
      renderer.sortObjects = sortObjects;
      // Let go of the world's objects until the next batch.
      for (const proxy of meshes) {
        proxy.geometry = emptyGeometry;
        proxy.visible = false;
      }
      for (const proxy of instanced) {
        proxy.geometry = emptyGeometry;
        proxy.instanceMatrix = ownMatrices.get(proxy)!;
        proxy.instanceColor = null;
        proxy.visible = false;
      }
    }
    for (const { object, buffers } of batch) {
      warmedObjects.add((object as THREE.InstancedMesh).isInstancedMesh ? object : object.geometry);
      for (const buffer of buffers) uploaded.add(buffer);
    }
  };

  return {
    /**
     * Call once per rendered frame, after the frame's render, with its rAF
     * timestamp and whether the frame loop is display-paced (flight) rather
     * than on one of its slow title, paused or unfocused cadences. Uploads
     * what fits in the frame's remaining time, never on a shadow-pass frame
     * and not for a while after a late display-paced frame.
     */
    warm(timestamp: number, anchorX: number, anchorZ: number, shadowPassThisFrame: boolean, displayPaced: boolean) {
      let slot = FRAME_SLOT_MS;
      if (!displayPaced) {
        // The slow cadences step by whole vsyncs by design: never "late",
        // and the slot is the gap since the last frame.
        slot = lastFrameAt === null ? FRAME_SLOT_MS : Math.min(SLOW_FRAME_MAX_SLOT_MS, Math.max(FRAME_SLOT_MS, timestamp - lastFrameAt));
        lastFrameAt = timestamp;
        pacedFrameAt = null;
      } else {
        if (pacedFrameAt !== null) {
          const interval = timestamp - pacedFrameAt;
          intervals[intervalCursor] = interval;
          intervalCursor = (intervalCursor + 1) % intervals.length;
          let period = Infinity;
          for (const value of intervals) period = Math.min(period, value);
          // A 50 Hz panel's frames are never late for arriving every 20 ms.
          slot = Math.max(FRAME_SLOT_MS, period);
          if (interval > slot + FRAME_LATE_MS && !afterShadowPass) holdUntil = timestamp + LATE_HOLD_MS;
        }
        pacedFrameAt = timestamp;
        lastFrameAt = timestamp;
      }
      afterShadowPass = shadowPassThisFrame;
      if (shadowPassThisFrame || timestamp < holdUntil) return;
      const now = performance.now();
      const slowCadence = !displayPaced;
      const ceiling = slowCadence ? Math.min(SLOW_FRAME_MAX_WARM_MS, slot * 0.1) : MAX_WARM_MS;
      const allowance = Math.min(ceiling, slot - (now - timestamp) - FRAME_MARGIN_MS);
      if (allowance < MIN_WARM_MS) return;
      if (now >= nextRefreshAt) {
        nextRefreshAt = now + QUEUE_REFRESH_MS;
        refreshQueue(anchorX, anchorZ);
      }
      const batch: Pending[] = [];
      let predicted = RENDER_OVERHEAD_MS;
      let bytes = 0;
      // Nearest first, so a sector's objects are always offered an empty
      // batch before anything farther away. One that does not fit this frame
      // waits for a later one without holding up what is queued behind it.
      let index = 0;
      let waitingSectors = 0;
      while (index < queue.length && waitingSectors < MAX_WAITING_SECTORS_PER_FRAME) {
        const sector = queue[index];
        if (warmSectors.has(sector) || !attachedAndShown(sector)) {
          // Hidden or detached for now; the next refresh looks again.
          queue.splice(index, 1);
          continue;
        }
        let waiting = false;
        for (const item of pendingIn(sector)) {
          const cost = (item.bytes / 1024) * msPerKb;
          // Judged as the frame will pay for it, fixed render cost included:
          // an object under the ceiling by less than that could never fit.
          const oversize = RENDER_OVERHEAD_MS + cost > ceiling || item.bytes > MAX_BYTES_PER_FRAME;
          if (oversize && !slowCadence) {
            // More than a flight frame can spare: left to its first real
            // draw (or uploaded here on the title screen or while paused).
            continue;
          }
          // On the slow cadences one oversized object still goes through
          // alone on a frame with the full allowance to spare.
          const fits = (predicted + cost <= allowance && bytes + item.bytes <= MAX_BYTES_PER_FRAME)
            || (oversize && batch.length === 0 && allowance >= ceiling);
          if (!fits) {
            waiting = true;
            continue;
          }
          batch.push(item);
          predicted += cost;
          bytes += item.bytes;
        }
        if (waiting) {
          waitingSectors++;
          index++;
        } else {
          warmSectors.add(sector);
          queue.splice(index, 1);
        }
      }
      if (batch.length === 0) return;
      const start = performance.now();
      upload(batch);
      const elapsed = performance.now() - start;
      uploadedBytes += bytes;
      const kb = bytes / 1024;
      if (kb > 32) msPerKb = Math.max(MIN_MS_PER_KB, msPerKb + (Math.max(0, elapsed - RENDER_OVERHEAD_MS) / kb - msPerKb) * 0.25);
    },
    /** For diagnostics: what has gone up so far and what is still queued. */
    stats() {
      return { uploadedBytes, queuedSectors: queue.length };
    },
    dispose() {
      standInScene.clear();
      hidden.dispose();
      queue = [];
    },
  };
}
