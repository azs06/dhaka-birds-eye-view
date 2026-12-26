import * as THREE from "three";
import type { MapPoint } from "./types";

/** Distances (m) are stored as a share of this, so anything further from a bank reads as open water. */
export const SHORE_RANGE = 60;
const CELL = 1_000;

// Two squares that follow the bird: a sharp one for the surf and foam at the bank, and a wide one
// for the colour of the shallows. Rect is centre x, centre z, 1 / side, 1 once drawn.
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;
export const shoreUniforms = {
  uShoreNear: { value: blank as THREE.Texture },
  uShoreFar: { value: blank as THREE.Texture },
  uShoreNearRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  uShoreFarRect: { value: new THREE.Vector4(0, 0, 1, 0) },
};

/** Bank pieces as x1, z1, x2, z2. */
export type ShoreBanks = number[];

/**
 * The edges of a water polygon that face land. Neighbouring OSM polygons split one river into
 * pieces; `inOtherWater` drops the seams between them, which would otherwise break as surf midstream.
 */
export function landwardEdges(
  points: MapPoint[],
  inOtherWater: (x: number, z: number) => boolean,
  out: ShoreBanks,
) {
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    twiceArea += x1 * z2 - x2 * z1;
  }
  const outward = twiceArea > 0 ? 1.5 : -1.5;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) continue;
    const steps = Math.ceil(length / 24);
    let from = -1;
    for (let step = 0; step <= steps; step++) {
      const t = (step + 0.5) / steps;
      const land = step < steps
        && !inOtherWater(x1 + dx * t + (dz / length) * outward, z1 + dz * t - (dx / length) * outward);
      if (land && from < 0) from = step;
      if (!land && from >= 0) {
        out.push(x1 + dx * (from / steps), z1 + dz * (from / steps), x1 + dx * (step / steps), z1 + dz * (step / steps));
        from = -1;
      }
    }
  }
}

/**
 * Draws the distance to the nearest bank into textures around the bird. Each bank piece is a quad
 * holding its own distance, and MIN blending keeps the nearest. It redraws only once the bird has
 * moved a good part of the margin, about once a second in flight.
 */
export function createShoreField(renderer: THREE.WebGLRenderer, lite: boolean) {
  const cells = new Map<string, number[]>();
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  let capacity = 0;
  let pieces = new THREE.InstancedBufferAttribute(new Float32Array(0), 4);
  const material = new THREE.ShaderMaterial({
    uniforms: { rect: { value: new THREE.Vector4() } },
    vertexShader: `
      attribute vec4 piece;
      uniform vec4 rect;
      varying vec2 point;
      varying vec4 ends;
      void main() {
        vec2 along = normalize(piece.zw - piece.xy);
        point = (position.x < 0. ? piece.xy : piece.zw)
              + (along * position.x + vec2(-along.y, along.x) * position.y) * ${SHORE_RANGE}.;
        // Relative to the square, so interpolation keeps its precision 16 km out.
        ends = piece - rect.xyxy;
        point -= rect.xy;
        gl_Position = vec4(point * rect.z * 2., 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 point;
      varying vec4 ends;
      void main() {
        vec2 along = ends.zw - ends.xy, from = point - ends.xy;
        float t = clamp(dot(from, along) / dot(along, along), 0., 1.);
        gl_FragColor = vec4(min(1., length(from - along * t) / ${SHORE_RANGE}.));
      }`,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MinEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const square = (side: number, resolution: number, texture: { value: THREE.Texture }, rect: { value: THREE.Vector4 }) => {
    const target = new THREE.WebGLRenderTarget(resolution, resolution, {
      format: THREE.RedFormat, type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    texture.value = target.texture;
    rect.value.set(0, 0, 1 / side, 0);
    return { side, target, texture, rect: rect.value };
  };
  const squares = [
    square(lite ? 480 : 720, lite ? 512 : 1024, shoreUniforms.uShoreNear, shoreUniforms.uShoreNearRect),
    square(4_096, lite ? 512 : 1024, shoreUniforms.uShoreFar, shoreUniforms.uShoreFarRect),
  ];

  const white = new THREE.Color(0xffffff);
  const oldColor = new THREE.Color();
  const draw = ({ side, target, rect }: (typeof squares)[number], x: number, z: number) => {
    const reach = side / 2 + SHORE_RANGE;
    const found: number[][] = [];
    let count = 0;
    for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) {
      for (let cz = Math.floor((z - reach) / CELL); cz <= Math.floor((z + reach) / CELL); cz++) {
        const cell = cells.get(`${cx}:${cz}`);
        if (!cell) continue;
        found.push(cell);
        count += cell.length / 4;
      }
    }
    if (count > capacity) {
      // A geometry cannot grow an attribute in place: drop the old buffer first.
      geometry.dispose();
      capacity = Math.ceil(count * 1.5);
      pieces = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute("piece", pieces);
    }
    let offset = 0;
    for (const cell of found) {
      pieces.array.set(cell, offset);
      offset += cell.length;
    }
    pieces.clearUpdateRanges();
    pieces.addUpdateRange(0, offset);
    pieces.needsUpdate = true;
    geometry.instanceCount = count;
    mesh.visible = count > 0;
    rect.set(x, z, 1 / side, 1);
    material.uniforms.rect.value.copy(rect);

    const oldTarget = renderer.getRenderTarget();
    const oldAlpha = renderer.getClearAlpha();
    const shadowsDue = renderer.shadowMap.needsUpdate;
    renderer.getClearColor(oldColor);
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(white, 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldColor, oldAlpha);
    renderer.shadowMap.needsUpdate = shadowsDue;
  };

  return {
    setBanks(banks: ShoreBanks) {
      cells.clear();
      for (let i = 0; i < banks.length; i += 4) {
        // Long pieces go in every cell they touch; MIN blending makes repeats harmless.
        const [x1, z1, x2, z2] = [banks[i], banks[i + 1], banks[i + 2], banks[i + 3]];
        for (let cx = Math.floor(Math.min(x1, x2) / CELL); cx <= Math.floor(Math.max(x1, x2) / CELL); cx++) {
          for (let cz = Math.floor(Math.min(z1, z2) / CELL); cz <= Math.floor(Math.max(z1, z2) / CELL); cz++) {
            const key = `${cx}:${cz}`;
            const cell = cells.get(key);
            if (cell) cell.push(x1, z1, x2, z2);
            else cells.set(key, [x1, z1, x2, z2]);
          }
        }
      }
      for (const { rect } of squares) rect.w = 0;
    },
    update(x: number, z: number) {
      for (const entry of squares) {
        const { rect, side } = entry;
        if (rect.w > 0 && Math.max(Math.abs(x - rect.x), Math.abs(z - rect.y)) < side * 0.05) continue;
        draw(entry, x, z);
      }
    },
    dispose() {
      for (const { target, texture, rect } of squares) {
        texture.value = blank;
        rect.w = 0;
        target.dispose();
      }
      geometry.dispose();
      material.dispose();
    },
  };
}
