// The frame every background tile slice is fitted into (the game's 60 fps
// target, or the display's own slower refresh), how late a frame may arrive
// and still count as on time, and the range of time a frame hands to tiles.
const TILE_FRAME_MS = 1000 / 60;
const TILE_FRAME_LATE_MS = 1.5;
const TILE_FRAME_MARGIN_MS = 2;
const MAX_TILE_SLICE_MS = 3.5;
const MIN_TILE_SLICE_MS = 0.75;
// After a late frame the slice stays cut this long before it starts to grow
// back, so it does not probe straight back into the overrun.
const TILE_SLICE_HOLD_MS = 1_000;
const TILE_SLICE_REGROW_MS = 0.25;
// The display's frame period is the shortest gap seen over this many frames.
const FRAME_PERIOD_WINDOW = 120;

/**
 * Paces background tile building against the frame loop, one slice per
 * animation frame, so streaming can never be what makes a frame late.
 *
 * Each frame grants an allowance, banked as credit. A frame that ran past
 * its slot (the render plus the last slice) cuts the allowance by the
 * overrun at once; frames on time win it back slowly, after a hold. A tile
 * build cannot be split, so a tile only starts once the bank holds a typical
 * tile's cost, and what it really took is charged back, debt included. The
 * allowance never drops below a floor, so streaming always progresses, at
 * no more than the floor's cost per frame on average however slow a tile is.
 */
export function createTileSlicePacer(now: () => number = () => performance.now()) {
  let frameAt: number | null = null;
  let sliceMs = MAX_TILE_SLICE_MS;
  let credit = MAX_TILE_SLICE_MS;
  let averageTileMs = 1;
  let holdUntil = -Infinity;
  const intervals = new Array<number>(FRAME_PERIOD_WINDOW).fill(TILE_FRAME_MS);
  let intervalCursor = 0;
  return {
    /** Call on every animation frame the builder sees, with its rAF timestamp. */
    startFrame(timestamp: number) {
      if (frameAt !== null) {
        const interval = timestamp - frameAt;
        intervals[intervalCursor] = interval;
        intervalCursor = (intervalCursor + 1) % intervals.length;
        // A 50 Hz panel's frames are never "late" for arriving every 20 ms;
        // anything faster than 60 Hz still answers to the 60 fps slot.
        let period = Infinity;
        for (const value of intervals) period = Math.min(period, value);
        const slot = Math.max(TILE_FRAME_MS, period);
        if (interval > slot + TILE_FRAME_LATE_MS) {
          sliceMs = Math.max(MIN_TILE_SLICE_MS, sliceMs - (interval - slot));
          holdUntil = timestamp + TILE_SLICE_HOLD_MS;
        } else if (timestamp > holdUntil) {
          sliceMs = Math.min(MAX_TILE_SLICE_MS, sliceMs + TILE_SLICE_REGROW_MS);
        }
      }
      frameAt = timestamp;
      // Nor hand out more than this frame has left, if the frame loop already
      // spent most of it before the builder's callback.
      const headroom = TILE_FRAME_MS - (now() - timestamp) - TILE_FRAME_MARGIN_MS;
      const allowance = Math.max(MIN_TILE_SLICE_MS, Math.min(sliceMs, headroom));
      credit = Math.min(credit + allowance, Math.max(sliceMs, averageTileMs));
    },
    /** Whether the bank holds a typical tile's cost. */
    canStart() {
      return credit >= averageTileMs;
    },
    /** Charges work done since the last call; `builtTile` updates the typical cost. */
    spend(ms: number, builtTile: boolean) {
      credit -= ms;
      if (builtTile) averageTileMs += (ms - averageTileMs) * 0.25;
    },
  };
}
