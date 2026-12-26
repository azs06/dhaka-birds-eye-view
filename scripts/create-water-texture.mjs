// Bakes public/textures/cozy-water.png, the tiling detail map of the water material:
//   R  = foam lace, the walls left between bubbles of many sizes, ranked so that keeping the
//        texels above 1 - d covers the share d of the surface
//   GB = slope of a small crested wind-sea (0.5 = flat)
// Baked rather than generated in the browser because the lace costs start-up time.
//
// laceField and rippleSlopes are ported from Cozywater (webgl2/textures.ts),
// https://github.com/LeanEntropy/cozywater, MIT License, Copyright (c) 2026 Civax.
// The full notice is in THIRD_PARTY_NOTICES.md.
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const N = 256;

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function laceField() {
  const rnd = randomFrom(9127);
  /** Tiling value noise of p cells along a side, -0.5..0.5. */
  const noise = (p) => {
    const lattice = Float32Array.from({ length: p * p }, rnd);
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const qx = ((x + 0.5) / N) * p, qy = ((y + 0.5) / N) * p;
      const ix = Math.floor(qx), iy = Math.floor(qy);
      const ease = (f) => f * f * (3 - 2 * f);
      const fx = ease(qx - ix), fy = ease(qy - iy);
      const at = (cx, cy) => lattice[(cy % p) * p + (cx % p)];
      out[y * N + x] = (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy)
        + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy - 0.5;
    }
    return out;
  };
  /** Share of the field below each value, 0..1. */
  const rank = (field) => {
    const order = Uint32Array.from(field, (_, i) => i).sort((a, b) => field[a] - field[b]);
    const out = new Float32Array(field.length);
    order.forEach((index, place) => { out[index] = place / (field.length - 1); });
    return out;
  };
  /** Distance to the nearest wall between warped, unequal cells, p of them along a side. */
  const walls = (p, warps) => {
    const cells = Float32Array.from({ length: p * p * 3 }, (_, i) => (i % 3 === 2 ? 1.5 * rnd() ** 3 : rnd()));
    const bend = warps.map(([gain, scale]) => ({ gain, x: noise(scale), y: noise(scale) }));
    const out = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) {
      let x = ((i % N) + 0.5) / N;
      let y = (Math.floor(i / N) + 0.5) / N;
      for (const b of bend) {
        x += b.gain * b.x[i];
        y += b.gain * b.y[i];
      }
      x = (x - Math.floor(x)) * p;
      y = (y - Math.floor(y)) * p;
      const ix = Math.floor(x), iy = Math.floor(y);
      let near = 9, next = 9;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const o = 3 * (p * ((iy + dy + p) % p) + ((ix + dx + p) % p));
        const d = Math.hypot(x - ix - dx - cells[o], y - iy - dy - cells[o + 1]) - cells[o + 2];
        if (d < near) {
          next = near;
          near = d;
        } else if (d < next) next = d;
      }
      out[i] = next - near;
    }
    return rank(out);
  };
  const strands = walls(8, [[0.12, 4], [0.06, 11], [0.02, 31]]);
  const web = walls(26, [[0.03, 9], [0.016, 29], [0.008, 61]]);
  const patch = [noise(5), noise(12), noise(37)];
  const swell = [noise(6), noise(17)];
  return rank(strands.map((strand, i) => {
    const thin = Math.min(1, Math.max(0, 0.5 + 0.9 * swell[0][i] + 0.5 * swell[1][i]));
    return Math.min(strand, 0.1 + 0.95 * web[i] + 0.25 * thin)
      + 0.22 * (patch[0][i] + 0.6 * patch[1][i] + 0.35 * patch[2][i]);
  })).map((v) => 1 - v);
}

function rippleSlopes() {
  const rnd = randomFrom(4127);
  /** Periodic gradient noise, px cells across and py down. */
  const gradientNoise = (px, py) => {
    const gradients = Array.from({ length: px * py }, () => [rnd() * 2 - 1, rnd() * 2 - 1]);
    const ease = (f) => f * f * f * (f * (f * 6 - 15) + 10);
    return (u, v) => {
      const qx = u * px, qy = v * py;
      const ix = Math.floor(qx), iy = Math.floor(qy);
      const fx = qx - ix, fy = qy - iy;
      const at = (cx, cy) => {
        const g = gradients[((iy + cy) % py) * px + ((ix + cx) % px)];
        return g[0] * (fx - cx) + g[1] * (fy - cy);
      };
      const top = at(0, 0) + (at(1, 0) - at(0, 0)) * ease(fx);
      const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * ease(fx);
      return top + (bottom - top) * ease(fy);
    };
  };
  const low = gradientNoise(5, 8), mid = gradientNoise(9, 15), high = gradientNoise(19, 28);
  const height = Float32Array.from({ length: N * N }, (_, i) => {
    const u = ((i % N) + 0.5) / N, v = (Math.floor(i / N) + 0.5) / N;
    // The middle octave is folded into ridges: pointed crests catch the sun.
    return low(u, v) + 0.55 * (0.5 - Math.abs(mid(u, v)) * 1.6) + 0.3 * high(u, v);
  });
  const at = (x, y) => height[((y + N) % N) * N + ((x + N) % N)];
  const slopes = new Float32Array(N * N * 2);
  let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const sx = at(x + 1, y) - at(x - 1, y), sy = at(x, y + 1) - at(x, y - 1);
    slopes.set([sx, sy], (y * N + x) * 2);
    sum += sx * sx + sy * sy;
  }
  const rms = Math.sqrt(sum / (2 * N * N));
  return slopes.map((v) => Math.min(1, Math.max(0, v / (6 * rms) + 0.5)));
}

const lace = laceField();
const ripple = rippleSlopes();
const raw = Buffer.alloc(N * (1 + N * 3));
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const i = y * N + x;
  const o = y * (1 + N * 3) + 1 + x * 3;
  raw[o] = Math.round(lace[i] * 255);
  raw[o + 1] = Math.round(ripple[i * 2] * 255);
  raw[o + 2] = Math.round(ripple[i * 2 + 1] * 255);
}
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(N, 0);
header.writeUInt32BE(N, 4);
header.set([8, 2, 0, 0, 0], 8);
writeFileSync(new URL("../public/textures/cozy-water.png", import.meta.url), Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", header), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
]));
