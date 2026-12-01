import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef } from "react";

const TOUCH_STICK_RADIUS = 52;
const TOUCH_STICK_DEADZONE = 0.14;

/**
 * Analog steering pad for touchscreens. It reports a continuous [-1, 1] pair
 * rather than synthesised key presses so the flight model gets proportional
 * banking and climb, which a four-way keypad cannot express.
 */
export function TouchStick({ onAxes, label }: { onAxes: (turn: number, climb: number) => void; label: string }) {
  const padRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);

  const applyOffset = useCallback((offsetX: number, offsetY: number) => {
    const distance = Math.hypot(offsetX, offsetY);
    const limit = distance > TOUCH_STICK_RADIUS ? TOUCH_STICK_RADIUS / distance : 1;
    const clampedX = offsetX * limit;
    const clampedY = offsetY * limit;
    if (knobRef.current) knobRef.current.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
    const normalizedX = clampedX / TOUCH_STICK_RADIUS;
    const normalizedY = clampedY / TOUCH_STICK_RADIUS;
    // Rescale past the deadzone so the very first responsive input is gentle
    // instead of jumping straight to 14% deflection.
    const shape = (value: number) => {
      const magnitude = Math.abs(value);
      if (magnitude < TOUCH_STICK_DEADZONE) return 0;
      return Math.sign(value) * ((magnitude - TOUCH_STICK_DEADZONE) / (1 - TOUCH_STICK_DEADZONE));
    };
    // Left on screen is a left bank, and screen-up is a climb, so Y inverts.
    onAxes(-shape(normalizedX), -shape(normalizedY));
  }, [onAxes]);

  const release = useCallback(() => {
    pointerIdRef.current = null;
    if (knobRef.current) knobRef.current.style.transform = "";
    if (padRef.current) padRef.current.dataset.active = "false";
    onAxes(0, 0);
  }, [onAxes]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.active = "true";
    const bounds = event.currentTarget.getBoundingClientRect();
    applyOffset(event.clientX - (bounds.left + bounds.width / 2), event.clientY - (bounds.top + bounds.height / 2));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    applyOffset(event.clientX - (bounds.left + bounds.width / 2), event.clientY - (bounds.top + bounds.height / 2));
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    release();
  };

  // A stick left deflected while the component unmounts would steer forever.
  useEffect(() => () => onAxes(0, 0), [onAxes]);

  return (
    <div
      ref={padRef}
      className="touch-stick"
      data-active="false"
      role="application"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <i className="touch-stick-axis" aria-hidden="true" />
      <div ref={knobRef} className="touch-stick-knob" aria-hidden="true" />
    </div>
  );
}

/** Press-and-hold button that maps a touch to a sustained flight key. */
export function TouchHoldButton({
  label,
  hint,
  onHold,
  className = "",
}: {
  label: string;
  hint: string;
  onHold: (held: boolean) => void;
  className?: string;
}) {
  const activePointer = useRef<number | null>(null);
  const end = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    event.currentTarget.dataset.held = "false";
    onHold(false);
  };
  return (
    <button
      type="button"
      className={`touch-button ${className}`.trim()}
      data-held="false"
      aria-label={hint}
      onPointerDown={(event) => {
        activePointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.dataset.held = "true";
        onHold(true);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      // Releasing outside the button must still release the key.
      onLostPointerCapture={() => {
        if (activePointer.current === null) return;
        activePointer.current = null;
        onHold(false);
      }}
    >{label}</button>
  );
}
