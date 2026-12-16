export const WATER_LEVEL = 0.5;
export const DIVE_FLOOR = WATER_LEVEL - 2.2;
const BANK_CLEARANCE = WATER_LEVEL + 1.5;

// Keep a diving bird from snapping straight to MIN_FLIGHT_ALTITUDE if it turns
// or drifts across a bank while below normal floor. Stay above ground/roads and
// lift the floor smoothly while pull-out climbs back to safe flight height.
export function diveFloorAltitude(
  previousHeight: number,
  overWater: boolean,
  minAltitude: number,
  dt: number,
) {
  if (overWater) return DIVE_FLOOR;
  if (previousHeight >= minAltitude) return minAltitude;
  return Math.min(minAltitude, Math.max(BANK_CLEARANCE, previousHeight + 14 * dt));
}

// Reserve enough water for the pullout. Check intermediate points too so a
// bridge or narrow peninsula between two open ends interrupts the dive.
export function clearDivePath(
  open: (x: number, z: number) => boolean,
  x: number, z: number, yaw: number, speed: number,
) {
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  const reach = Math.max(24, speed * 1.25);
  for (let s = 0; s < reach; s += 6) {
    if (!open(x + dx * s, z + dz * s)) return false;
  }
  return open(x + dx * reach, z + dz * reach);
}

// A held descent gives one plunge. Buoyancy takes over at entry, even if
// the player keeps holding down. Release above the surface to dive again.
export class WaterDive {
  submerged = false;
  recovering = false;

  reset() {
    this.submerged = this.recovering = false;
  }

  update(height: number, descending: boolean, openWater: boolean) {
    if (!openWater) {
      this.reset();
      return;
    }
    if (!this.recovering && height <= WATER_LEVEL) {
      this.submerged = this.recovering = true;
      return "entry";
    }
    if (this.submerged && height > WATER_LEVEL) {
      this.submerged = false;
      return "exit";
    }
    if (!descending && height > WATER_LEVEL + 3) this.recovering = false;
  }
}

// At a steep angle the bottom of the near plane reaches the water before
// the lens does. Keep that corner clear even when the camera pitches down.
export function waterNearPlane(cameraHeight: number) {
  return Math.min(2, Math.max(0.15, (cameraHeight - 0.75) * 0.5));
}
