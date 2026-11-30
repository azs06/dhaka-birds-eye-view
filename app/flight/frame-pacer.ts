// Display-locked frame pacing for active flight. Rendering every n-th vsync is
// the only way to keep frame gaps exactly even: a fixed 60 fps budget on a
// 75 Hz panel can only alternate one and two vsyncs (13 / 27 ms), which reads
// as judder however high the average is. The pacer therefore works out the
// display's refresh interval from the rAF timestamps themselves and counts
// vsyncs instead of comparing times. It has no dependencies so the node-side
// pacing simulation exercises exactly this code.

// Recent rAF intervals kept for the refresh estimate, and how often (in
// callbacks) the estimate is redone. 48 callbacks is 0.8 s at 60 Hz and 0.2 s
// at 240 Hz, so a window dragged to another display re-paces within a second.
const INTERVAL_WINDOW = 48;
const REESTIMATE_EVERY = 8;
// Gaps outside this range are not vsync intervals: a hidden tab or a long
// stall at the top, a doubled callback at the bottom.
const MAX_INTERVAL_MS = 100;
const MIN_INTERVAL_MS = 1;
// The divisor aims for about 60 fps: floor(refreshHz / 60 + bias). A bias of
// 0.25 would put 165 Hz exactly on the 2 / 3 boundary, so measurement noise
// would flip a common gaming panel between 82 and 55 fps; 0.3 moves every
// boundary (102, 162, 222 Hz) off the rates panels actually ship at. The
// hysteresis keeps an estimate that hovers on a boundary from flapping.
const DIVISOR_BIAS = 0.3;
const DIVISOR_HYSTERESIS = 0.03;

export type VsyncPacer = {
  /** Feed every rAF timestamp, rendered or not. */
  observe: (timestamp: number) => void;
  /** Whether enough vsyncs have passed since the last rendered frame. */
  due: () => boolean;
  /** Call when a frame is rendered on the current vsync. */
  markRendered: () => void;
  /** Make the next callback due whatever the count says. */
  wake: () => void;
  /** Vsyncs since the last rendered frame, as of the latest callback. */
  readonly vsyncsSinceRender: number;
  /** Estimated display refresh interval in ms. */
  readonly intervalMs: number;
  /** Vsyncs per rendered frame in active flight. */
  readonly divisor: number;
};

export function vsyncDivisorFor(refreshHz: number, current = 0) {
  const candidate = refreshHz / 60 + DIVISOR_BIAS;
  if (current >= 1 && candidate >= current - DIVISOR_HYSTERESIS && candidate < current + 1 + DIVISOR_HYSTERESIS) {
    return current;
  }
  return Math.max(1, Math.floor(candidate));
}

export function createVsyncPacer(): VsyncPacer {
  const intervals = new Float64Array(INTERVAL_WINDOW);
  const sorted = new Float64Array(INTERVAL_WINDOW);
  let stored = 0;
  let head = 0;
  let sinceEstimate = 0;
  let lastTimestamp = Number.NaN;
  let intervalMs = 1000 / 60;
  let divisor = 1;
  let vsyncsSinceRender = Number.POSITIVE_INFINITY;

  // Index of the first sorted value above `limit` among the first `count`.
  const upperIndex = (count: number, limit: number) => {
    let low = 0;
    let high = count;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (sorted[mid] <= limit) low = mid + 1;
      else high = mid;
    }
    return low;
  };

  // Intervals cluster at whole multiples of the refresh interval: one vsync
  // when the page keeps up, two or three after a slow frame. The shortest
  // cluster is the display. A low percentile finds it even when most frames
  // overrun, and its median, re-taken over a band around that first guess so
  // a jittery cluster is not cut in half, is a coarse estimate. A single
  // interval carries the full timestamp jitter, though, which at 165 Hz is
  // enough to drift a median across the 2 / 3 divisor boundary. So the coarse
  // value only says how many vsyncs each interval spans, and the estimate is
  // the window's total time over its total vsyncs: consecutive intervals
  // telescope, and the jitter of all but the end timestamps cancels.
  const reestimate = () => {
    for (let i = 0; i < INTERVAL_WINDOW; i++) sorted[i] = i < stored ? intervals[i] : Number.POSITIVE_INFINITY;
    sorted.sort();
    const low = sorted[Math.floor(stored * 0.1)];
    const firstCount = upperIndex(stored, low * 1.5);
    const firstGuess = sorted[(firstCount - 1) >> 1];
    const bandStart = upperIndex(stored, firstGuess * 0.5);
    const bandEnd = upperIndex(stored, firstGuess * 1.5);
    const coarse = sorted[(bandStart + bandEnd - 1) >> 1];
    let totalMs = 0;
    let totalVsyncs = 0;
    for (let i = 0; i < stored; i++) {
      totalMs += intervals[i];
      totalVsyncs += Math.max(1, Math.round(intervals[i] / coarse));
    }
    intervalMs = totalMs / totalVsyncs;
    divisor = vsyncDivisorFor(1000 / intervalMs, divisor);
  };

  return {
    observe(timestamp) {
      const delta = timestamp - lastTimestamp;
      lastTimestamp = timestamp;
      if (!(delta > 0)) return;
      if (delta >= MIN_INTERVAL_MS && delta <= MAX_INTERVAL_MS) {
        intervals[head] = delta;
        head = (head + 1) % INTERVAL_WINDOW;
        stored = Math.min(stored + 1, INTERVAL_WINDOW);
        if (++sinceEstimate >= REESTIMATE_EVERY) {
          sinceEstimate = 0;
          reestimate();
        }
      }
      // A callback that arrives late still stands for every vsync it missed,
      // so a stalled frame never makes the next one wait longer.
      vsyncsSinceRender += Math.max(1, Math.round(delta / intervalMs));
    },
    due: () => vsyncsSinceRender >= divisor,
    markRendered() {
      vsyncsSinceRender = 0;
    },
    wake() {
      vsyncsSinceRender = Number.POSITIVE_INFINITY;
    },
    get vsyncsSinceRender() {
      return vsyncsSinceRender;
    },
    get intervalMs() {
      return intervalMs;
    },
    get divisor() {
      return divisor;
    },
  };
}
