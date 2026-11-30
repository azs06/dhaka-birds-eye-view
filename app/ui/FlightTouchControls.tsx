import { type RefObject } from "react";
import type { FlightActions } from "../flight/types";
import type { Strings } from "../i18n";
import { TouchHoldButton, TouchStick } from "./TouchControls";

type FlightTouchControlsProps = {
  flightActionsRef: RefObject<FlightActions | null>;
  t: Strings;
  resting: boolean;
  setFlightAxes: (turn: number, climb: number) => void;
  holdFlightKey: (code: string, held: boolean) => void;
};

export function FlightTouchControls({
  flightActionsRef, t, resting, setFlightAxes, holdFlightKey,
}: FlightTouchControlsProps) {
  return (
    <section className="touch-controls" aria-label={t.touchControls}>
      <TouchStick onAxes={setFlightAxes} label={t.touchStick} />
      <div className="touch-actions">
        <div className="touch-action-row">
          <button type="button" className="touch-button touch-secondary" aria-label={t.touchCameraHint} onClick={() => flightActionsRef.current?.toggleCamera()}>{t.touchCamera}</button>
          <button type="button" className="touch-button touch-secondary" aria-label={t.touchSitesHint} onClick={() => flightActionsRef.current?.cycleInspection()}>{t.touchSites}</button>
          <button type="button" className="touch-button touch-land" aria-label={t.touchLandHint} onClick={() => flightActionsRef.current?.togglePerch()}>{resting ? t.touchFly : t.touchLand}</button>
        </div>
        <div className="touch-action-row">
          <TouchHoldButton label={t.touchBrake} hint={t.touchBrakeHint} onHold={(held) => holdFlightKey("KeyQ", held)} />
          <TouchHoldButton label={t.touchBoost} hint={t.touchBoostHint} className="touch-boost" onHold={(held) => holdFlightKey("ShiftLeft", held)} />
        </div>
        <button type="button" className="touch-button touch-flap" aria-label={t.touchFlapHint} onPointerDown={() => flightActionsRef.current?.flap()}>{t.touchFlap}</button>
      </div>
    </section>
  );
}
