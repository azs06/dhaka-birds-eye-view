import * as THREE from "three";

/**
 * Shader pre-compilation, staged off the frame loop.
 *
 * three links a program the first time a (material, object kind, lighting,
 * fog, render target) combination is drawn, and checks it on first use, so a
 * part of the city seen for the first time in a turn could stall a frame for
 * tens of milliseconds. This compiles every combination the flight can draw
 * ahead of time, in short idle slices, and waits for the driver to finish
 * each program without blocking (KHR_parallel_shader_compile), then asks
 * each program for its uniforms and attributes so its one-off introspection
 * also runs here rather than on the frame that first draws with it.
 *
 * How it reaches the same program cache keys the frame will use
 * (WebGLPrograms.getParameters / getProgramCacheKey in three r185):
 * - Main pass. `renderer.compile(group, camera, scene)` keys a program on the
 *   material, the real scene's lights (counts and shadow casters), fog and
 *   environment, the canvas as render target (output colour space, tone
 *   mapping) and a handful of object and geometry facts: InstancedMesh with
 *   or without instanceColor, morph texture, skinning, points, and whether
 *   the geometry has positions, normals, tangents, 4-component colours or
 *   morph targets. `receiveShadow`, `castShadow`, `count` and the camera are
 *   not inputs. Each distinct (material, object facts) pair gets one stand-in
 *   object sharing the real geometry and material, so nothing is copied and
 *   the stand-ins never draw.
 * - Shadow depth pass. The depth materials belong to WebGLShadowMap, so they
 *   are mirrored here exactly as its getDepthMaterial builds them: a
 *   MeshDepthMaterial with the caster material's side mapped through
 *   shadowSide (front ↔ back), its map, alphaMap, alphaTest (0.5 for
 *   alphaToCoverage), displacement and wireframe. The shadow pass draws with
 *   no scene (no fog) into the shadow map (a render target, so linear output
 *   and no tone mapping), so these compile with the scene's fog lifted and a
 *   1×1 target bound. Program sharing is by cache key, so a program compiled
 *   for a mirrored depth material is the one the shadow pass picks up.
 *
 * Compiling leaves a material's per-renderer state as it was (its current
 * program, uniforms and the flags three compares before each draw), so
 * nothing that has already been drawn changes program because of a warm-up.
 */

// Most of a slice is spent in three building shader source; a new program
// cannot be split, so a slice can run over by one.
const SLICE_MS = 4;
const MIN_SLICE_MS = 2;
// When the page is never idle (a slow device in flight), slices still run
// this often, at the minimum length.
const IDLE_TIMEOUT_MS = 100;
// Variants already linked cost tens of microseconds, new ones milliseconds
// of shader source building that cannot be interrupted: batches stay small,
// and drop to one item after a batch that linked anything.
const MAX_BATCH = 8;
const READY_POLL_MS = 16;

// three r185 WebGLShadowMap: the side a caster's depth pass is drawn with.
const SHADOW_SIDE: Record<THREE.Side, THREE.Side> = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
};

// The material properties three's depth-material setup reads (getDepthMaterial).
type DepthSource = THREE.Material & {
  map?: THREE.Texture | null;
  alphaMap?: THREE.Texture | null;
  displacementMap?: THREE.Texture | null;
  displacementScale?: number;
  displacementBias?: number;
  wireframe?: boolean;
  wireframeLinewidth?: number;
  linewidth?: number;
};

type Drawable = THREE.Mesh | THREE.Line | THREE.Points | THREE.Sprite;
type ProgramHandle = THREE.WebGLProgram & { isReady?: () => boolean };

function isDrawable(object: THREE.Object3D): object is Drawable {
  return (object as THREE.Mesh).isMesh === true
    || (object as THREE.Line).isLine === true
    || (object as THREE.Points).isPoints === true
    || (object as THREE.Sprite).isSprite === true;
}

function materialsOf(object: Drawable) {
  return Array.isArray(object.material) ? object.material : [object.material];
}

const channel = (texture: THREE.Texture | null | undefined) => (texture ? texture.channel : -1);

/**
 * The object and geometry facts three's program parameters read. A depth
 * material has no normal map and no vertex colours, so tangents and colours
 * cannot change its program; `uv` only counts for points.
 */
function objectFacts(object: Drawable, depth = false) {
  if ((object as THREE.Sprite).isSprite) return "sprite";
  const instanced = object as THREE.InstancedMesh;
  const geometry = object.geometry as THREE.BufferGeometry;
  const { attributes, morphAttributes } = geometry;
  const kind = instanced.isInstancedMesh
    ? `instanced${instanced.instanceColor ? "+color" : ""}${instanced.morphTexture ? "+morph" : ""}`
    : (object as THREE.SkinnedMesh).isSkinnedMesh ? "skinned"
      : (object as THREE.Points).isPoints ? "points"
        : "mesh";
  return [
    kind,
    attributes.position ? 1 : 0,
    attributes.normal ? 1 : 0,
    !depth && attributes.tangent ? 1 : 0,
    kind === "points" && attributes.uv ? 1 : 0,
    !depth && attributes.color ? attributes.color.itemSize : 0,
    morphAttributes.position?.length ?? 0,
    morphAttributes.normal?.length ?? 0,
    morphAttributes.color?.length ?? 0,
  ].join(",");
}

/** A never-drawn object three reads the same program parameters from. */
function standIn(source: Drawable, material: THREE.Material): THREE.Object3D {
  if ((source as THREE.Sprite).isSprite) return new THREE.Sprite(material as THREE.SpriteMaterial);
  const geometry = source.geometry as THREE.BufferGeometry;
  const instanced = source as THREE.InstancedMesh;
  if (instanced.isInstancedMesh) {
    const proxy = new THREE.InstancedMesh(geometry, material, 0);
    // Only whether these exist is read; nothing here is ever uploaded.
    proxy.instanceColor = instanced.instanceColor;
    proxy.morphTexture = instanced.morphTexture;
    return proxy;
  }
  if ((source as THREE.SkinnedMesh).isSkinnedMesh) return new THREE.SkinnedMesh(geometry, material);
  if ((source as THREE.Points).isPoints) return new THREE.Points(geometry, material);
  // Lines key like meshes: no program parameter tells them apart.
  return new THREE.Mesh(geometry, material);
}

function depthSide(material: THREE.Material) {
  return material.shadowSide ?? SHADOW_SIDE[material.side];
}

function depthFacts(material: DepthSource) {
  const alphaTest = material.alphaToCoverage ? 0.5 : material.alphaTest;
  return [
    depthSide(material),
    channel(material.map),
    channel(material.alphaMap),
    alphaTest > 0 ? 1 : 0,
    channel(material.displacementMap),
    material.wireframe ? 1 : 0,
  ].join(",");
}

/** The depth material WebGLShadowMap draws `material`'s casters with. */
function mirrorDepthMaterial(material: DepthSource) {
  const depth = new THREE.MeshDepthMaterial();
  depth.side = depthSide(material);
  depth.wireframe = material.wireframe ?? false;
  depth.wireframeLinewidth = material.wireframeLinewidth ?? 1;
  depth.alphaMap = material.alphaMap ?? null;
  depth.alphaTest = material.alphaToCoverage ? 0.5 : material.alphaTest;
  depth.map = material.map ?? null;
  depth.displacementMap = material.displacementMap ?? null;
  depth.displacementScale = material.displacementScale ?? 1;
  depth.displacementBias = material.displacementBias ?? 0;
  depth.clipShadows = material.clipShadows;
  depth.clippingPlanes = material.clippingPlanes;
  depth.clipIntersection = material.clipIntersection;
  return depth;
}

// `source` is the game's own material a main-pass stand-in compiles; depth
// stand-ins compile a mirror material this warm-up owns.
type WarmUpItem = { object: THREE.Object3D; depth: boolean; source: THREE.Material | null };

export type ShaderWarmUp = ReturnType<typeof createShaderWarmUp>;

export function createShaderWarmUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const seen = new Set<string>();
  // Programs this warm-up linked, told apart from ones a draw linked.
  const warmPrograms = new WeakSet<THREE.WebGLProgram>();
  const primed = new WeakSet<THREE.WebGLProgram>();
  // Kept for the renderer's lifetime: disposing one would release its
  // program, and a program nothing else holds yet would be destroyed before
  // the shadow pass could pick it up.
  const depthMaterials: THREE.MeshDepthMaterial[] = [];
  let depthTarget: THREE.WebGLRenderTarget | null = null;
  let takeoffPrograms: Set<THREE.WebGLProgram> | null = null;
  let disposed = false;
  let running: Promise<void> | null = null;
  let queuedRoots: THREE.Object3D[] | null = null;
  let queued: Promise<void> | null = null;

  // Materials the game disposed while their stand-ins still waited to be
  // compiled (a bird swap between two idle slices). Compiling one would hand
  // a discarded material a fresh program that nothing ever releases.
  const disposedSources = new WeakSet<THREE.Material>();
  const onSourceDisposed = (event: { target: THREE.Material }) => {
    disposedSources.add(event.target);
    event.target.removeEventListener("dispose", onSourceDisposed);
  };

  const programs = () => renderer.info.programs ?? [];

  const nextSlice = () => new Promise<number>((resolve) => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(
        (deadline) => resolve(deadline.didTimeout ? MIN_SLICE_MS : Math.min(SLICE_MS, Math.max(MIN_SLICE_MS, deadline.timeRemaining()))),
        { timeout: IDLE_TIMEOUT_MS },
      );
    } else {
      window.setTimeout(() => resolve(SLICE_MS), READY_POLL_MS);
    }
  });

  const collect = (object: THREE.Object3D, items: WarmUpItem[]) => {
    if (!isDrawable(object)) return;
    // No BatchedMesh exists in this world; a stand-in could not mirror its
    // multi-draw state, so it is left to compile on first draw.
    if ((object as THREE.BatchedMesh).isBatchedMesh) return;
    const facts = objectFacts(object);
    const casts = object.castShadow && facts !== "sprite";
    for (const material of materialsOf(object)) {
      if (!material) continue;
      const mainKey = `${material.uuid}|${facts}`;
      if (!seen.has(mainKey)) {
        seen.add(mainKey);
        // The same listener function every time, so three registers it once
        // per material however many of its variants are collected.
        material.addEventListener("dispose", onSourceDisposed);
        items.push({ object: standIn(object, material), depth: false, source: material });
      }
      if (!casts) continue;
      const depthKey = `depth|${objectFacts(object, true)}|${depthFacts(material as DepthSource)}`;
      if (!seen.has(depthKey)) {
        seen.add(depthKey);
        const depth = mirrorDepthMaterial(material as DepthSource);
        depthMaterials.push(depth);
        items.push({ object: standIn(object as Drawable, depth), depth: true, source: null });
      }
    }
  };

  // Compiling only adds programs to a material's cache; whatever it would
  // otherwise leave as the material's current program and flags is put back.
  const compilePreserving = (group: THREE.Group, items: WarmUpItem[]) => {
    const saved: [Record<string, unknown>, Record<string, unknown>][] = [];
    for (const { object } of items) {
      for (const material of materialsOf(object as Drawable)) {
        const properties = renderer.properties.get(material) as Record<string, unknown>;
        if (properties.currentProgram !== undefined) saved.push([properties, { ...properties }]);
      }
    }
    const before = new Set(programs());
    try {
      renderer.compile(group, camera, scene);
    } finally {
      for (const [properties, snapshot] of saved) Object.assign(properties, snapshot);
    }
    let linked = 0;
    for (const program of programs()) {
      if (before.has(program)) continue;
      warmPrograms.add(program);
      linked++;
    }
    return linked;
  };

  /** Compiles a batch; returns how many programs it linked. */
  const compileBatch = (items: WarmUpItem[]) => {
    let linked = 0;
    const main = new THREE.Group();
    const depth = new THREE.Group();
    for (const item of items) (item.depth ? depth : main).add(item.object);
    if (main.children.length > 0) linked += compilePreserving(main, items.filter((item) => !item.depth));
    if (depth.children.length > 0) {
      // The shadow pass draws into its map with no scene: no fog, linear
      // output, no tone mapping. Lights still come from the real scene.
      depthTarget ??= new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
      const fog = scene.fog;
      const target = renderer.getRenderTarget();
      scene.fog = null;
      renderer.setRenderTarget(depthTarget);
      try {
        linked += compilePreserving(depth, items.filter((item) => item.depth));
      } finally {
        renderer.setRenderTarget(target);
        scene.fog = fog;
      }
    }
    main.clear();
    depth.clear();
    return linked;
  };

  const run = async (roots: THREE.Object3D[]) => {
    // Walk the scene (hidden objects included: they compile too) and the
    // extra roots, a slice at a time.
    const items: WarmUpItem[] = [];
    const stack: THREE.Object3D[] = [scene, ...roots];
    let sliceEnd = performance.now() + (await nextSlice());
    while (stack.length > 0) {
      if (performance.now() > sliceEnd) sliceEnd = performance.now() + (await nextSlice());
      if (disposed) return;
      const object = stack.pop()!;
      collect(object, items);
      for (const child of object.children) stack.push(child);
    }
    // Compile in batches sized from what the last one cost.
    let batch = 1;
    let index = 0;
    while (index < items.length) {
      const budget = await nextSlice();
      if (disposed || renderer.getContext().isContextLost()) return;
      const start = performance.now();
      while (index < items.length && performance.now() - start < budget) {
        const slice = items.slice(index, index + batch);
        index += slice.length;
        // Checked here, with no yield before the compile: see disposedSources.
        const live = slice.filter((item) => !item.source || !disposedSources.has(item.source));
        if (live.length === 0) continue;
        const batchStart = performance.now();
        const linked = compileBatch(live);
        const perItem = (performance.now() - batchStart) / live.length;
        batch = linked > 0 ? 1 : Math.max(1, Math.min(MAX_BATCH, Math.floor(budget / Math.max(perItem, 0.05))));
      }
    }
    // Wait for the driver without blocking, then run each program's
    // first-use introspection while nothing is waiting on it.
    for (;;) {
      if (disposed || renderer.getContext().isContextLost()) return;
      let waiting = false;
      const start = performance.now();
      for (const program of programs()) {
        if (primed.has(program)) continue;
        const ready = (program as ProgramHandle).isReady?.() ?? true;
        if (!ready) {
          waiting = true;
          continue;
        }
        if (performance.now() - start > SLICE_MS) {
          waiting = true;
          break;
        }
        program.getUniforms();
        program.getAttributes();
        primed.add(program);
      }
      if (!waiting) return;
      await new Promise((resolve) => window.setTimeout(resolve, READY_POLL_MS));
    }
  };

  /**
   * Compile everything the scene and `roots` (objects not in the scene, in
   * the states they will be drawn in) can draw. Variants already compiled
   * are skipped; a call made while one runs is merged into a single
   * follow-up run. Resolves once every program is linked and ready.
   */
  const request = (roots: THREE.Object3D[] = []): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (!running) {
      // Warm-up is an optimisation: a failure must never reach the map
      // build awaiting it, which would tear the live map down.
      running = run(roots)
        .catch((error: unknown) => {
          if (import.meta.env.DEV) console.warn("Shader warm-up stopped", error);
        })
        .finally(() => {
          running = null;
        });
      return running;
    }
    queuedRoots = [...(queuedRoots ?? []), ...roots];
    queued ??= running.then(() => {
      const next = queuedRoots ?? [];
      queuedRoots = null;
      queued = null;
      return request(next);
    });
    return queued;
  };

  return {
    run: request,
    /**
     * `run`, but resolves after `maxWaitMs` at the latest: for holding back a
     * reveal without holding it for long on a slow device, where the rest
     * carries on compiling in the background.
     */
    settle(roots: THREE.Object3D[], maxWaitMs: number): Promise<void> {
      return Promise.race([
        request(roots),
        new Promise<void>((resolve) => window.setTimeout(resolve, maxWaitMs)),
      ]);
    },
    /** Starts counting programs linked by draws from now on. */
    markTakeoff() {
      takeoffPrograms = new Set(programs());
    },
    /** Programs a draw had to link since take-off: each one was a hitch. */
    lateLinks() {
      if (!takeoffPrograms) return [];
      const known = takeoffPrograms;
      return programs()
        .filter((program) => !known.has(program) && !warmPrograms.has(program))
        .map((program) => ({ name: program.name, cacheKey: program.cacheKey }));
    },
    dispose() {
      disposed = true;
      for (const material of depthMaterials) material.dispose();
      depthMaterials.length = 0;
      depthTarget?.dispose();
      depthTarget = null;
    },
  };
}
