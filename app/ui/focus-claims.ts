type FocusClaim = "none" | "text" | "slider" | "activatable";
const SLIDER_CLAIMED_KEYS = new Set([
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown",
]);
const ACTIVATION_CLAIMED_KEYS = new Set(["Space", "Enter"]);

export function focusedControlClaim(target: EventTarget | null): FocusClaim {
  if (!(target instanceof Element)) return "none";
  const control = target.closest(
    "input, textarea, select, button, a[href], [contenteditable='true'], [role='slider'], [role='button']",
  );
  if (!control) return "none";
  if (control instanceof HTMLInputElement) return control.type === "range" ? "slider" : "text";
  if (control.getAttribute("role") === "slider") return "slider";
  if (control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement) return "text";
  if (control.getAttribute("contenteditable") === "true") return "text";
  return "activatable";
}

/** True when the focused control, not the flight, should receive this key. */
export function focusedControlClaimsKey(claim: FocusClaim, code: string) {
  // Escape is the universal dismiss key and is never surrendered.
  if (code === "Escape") return false;
  if (claim === "text") return true;
  if (claim === "slider") return SLIDER_CLAIMED_KEYS.has(code);
  if (claim === "activatable") return ACTIVATION_CLAIMED_KEYS.has(code);
  return false;
}
