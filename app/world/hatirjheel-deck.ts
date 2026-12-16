// Two OSM carriageways share the landmark's single arched deck.
export const HATIRJHEEL_WAYS = new Set([444229773, 222971703]);
export const DECK_HALF = 96.5;
export const DECK_TOP = 3.8;
export const DECK_END = 0.52;
export function deckY(s: number) {
  const ramp = Math.max(0, Math.min(1, (Math.abs(s) - 64) / (DECK_HALF - 64)));
  return DECK_TOP + (DECK_END - DECK_TOP) * ramp;
}
