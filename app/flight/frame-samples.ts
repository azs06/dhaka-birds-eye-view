// Only sort when the diagnostics are requested. A pause or background tab
// must not count as a dropped frame when the player returns.
export function createFrameSamples(capacity = 300) {
  const times = new Float64Array(capacity);
  let count = 0;
  let cursor = 0;
  let previous: number | null = null;
  function record(now: number, active: boolean) {
    if (active && previous !== null && now > previous) {
      times[cursor] = now - previous;
      cursor = (cursor + 1) % capacity;
      count = Math.min(count + 1, capacity);
    }
    previous = active ? now : null;
  }
  function read() {
    const sample = times.slice(0, count).sort();
    const percentile = (p: number) => sample[Math.ceil(count * p) - 1] ?? 0;
    const total = sample.reduce((sum, ms) => sum + ms, 0);
    return {
      count, fps: total ? 1000 * count / total : 0,
      p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99),
      over25Ms: sample.reduce((n, ms) => n + Number(ms > 25), 0),
    };
  }
  return { record, read };
}
