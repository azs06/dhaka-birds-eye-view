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

export type HydrodynamicState = {
  speed: number;
  verticalSpeed: number;
  /** 0 in air, up to 1 when fully submerged (damps steering/roll in water). */
  submersion: number;
  /** Ground-effect cushion & wake strength when skimming within 4.5 m of water. */
  skim: number;
};

// Real-time fluid response for a bird entering, plunging through, and skimming
// over open water:
// - Quadratic hydrodynamic drag arrests high-speed entries smoothly.
// - Archimedes buoyancy + depth pressure + wing hydroplaning return the bird
//   to the surface at a depth proportional to entry momentum.
// - Low skimming above the surface adds subtle aerodynamic ground-effect lift.
export function stepWaterHydrodynamics(
  height: number,
  speed: number,
  verticalSpeed: number,
  overWater: boolean,
  dt: number,
): HydrodynamicState {
  if (!overWater || dt <= 0) {
    return { speed, verticalSpeed, submersion: 0, skim: 0 };
  }
  const depth = WATER_LEVEL - height;
  if (depth <= 0) {
    const clearance = height - WATER_LEVEL;
    const skim = Math.max(0, Math.min(1, 1 - clearance / 4.5));
    // Aerodynamic ground effect near flat water gently cushions shallow skims.
    const groundEffect = skim * skim * Math.min(1, speed / 26) * 2.2;
    const nextVy = verticalSpeed < 0 ? verticalSpeed + groundEffect * dt : verticalSpeed;
    return { speed, verticalSpeed: nextVy, submersion: 0, skim };
  }

  // Smooth submersion fraction across the bird's ~0.55 m body depth.
  const submersion = Math.min(1, depth / 0.55);

  // Exact integration of quadratic horizontal water drag (dv/dt = -c * v^2)
  // plus streamlined underwater momentum so the bird glides cleanly through
  // its arc instead of stalling dead.
  const horizontalDrag = 0.085 * submersion;
  const draggedSpeed = speed / (1 + horizontalDrag * Math.max(0, speed) * dt);
  const nextSpeed = Math.max(7.5, draggedSpeed);

  // Vertical quadratic drag + Archimedes buoyancy (strong due to plumage air
  // sacs) + forward hydroplane lift once the plunge begins levelling out.
  const verticalDrag = 0.16 * submersion;
  const dampedVy = verticalSpeed / (1 + verticalDrag * Math.abs(verticalSpeed) * dt);
  const buoyancy = 26 * submersion + 14 * depth;
  const hydroplane = (dampedVy > -4 || depth > 0.35 ? 0.24 : 0.08) * nextSpeed * submersion;
  const nextVy = Math.min(13.5, dampedVy + (buoyancy + hydroplane) * dt);

  return { speed: nextSpeed, verticalSpeed: nextVy, submersion, skim: 1 };
}

// Compute normalized splash energy (0.35..1.4) from actual impact velocity.
export function splashEnergy(speed: number, verticalSpeed: number, kind: "entry" | "exit") {
  const impact = kind === "entry"
    ? Math.hypot(speed * 0.35, Math.max(0, -verticalSpeed) * 1.15)
    : Math.hypot(speed * 0.32, Math.max(0, verticalSpeed) * 1.2);
  return Math.max(0.35, Math.min(1.4, (impact - 4) / (kind === "entry" ? 18 : 14)));
}

// A held descent gives one plunge. Buoyancy takes over at entry, even if
// the player keeps holding down. Release above the surface to dive again.
export class WaterDive {
  submerged = false;
  recovering = false;
  maxDepth = 0;
  wetness = 0;
  entryEnergy = 1;

  reset() {
    this.submerged = this.recovering = false;
    this.maxDepth = 0;
    this.wetness = 0;
    this.entryEnergy = 1;
  }

  decayWetness(dt: number) {
    if (!this.submerged && this.wetness > 0) {
      this.wetness = Math.max(0, this.wetness - dt / 1.9);
    }
  }

  update(height: number, descending: boolean, openWater: boolean) {
    if (!openWater) {
      this.submerged = this.recovering = false;
      this.maxDepth = 0;
      return;
    }
    if (!this.recovering && height <= WATER_LEVEL) {
      this.submerged = this.recovering = true;
      this.maxDepth = Math.max(0, WATER_LEVEL - height);
      this.wetness = 1;
      return "entry";
    }
    if (this.submerged) {
      this.maxDepth = Math.max(this.maxDepth, WATER_LEVEL - height);
      if (height > WATER_LEVEL) {
        this.submerged = false;
        this.wetness = Math.min(1, 0.55 + this.maxDepth * 0.45);
        return "exit";
      }
    }
    if (!descending && height > WATER_LEVEL + 3) {
      this.recovering = false;
      this.maxDepth = 0;
    }
  }
}

// At a steep angle the bottom of the near plane reaches the water before
// the lens does. Keep that corner clear even when the camera pitches down.
export function waterNearPlane(cameraHeight: number) {
  return Math.min(2, Math.max(0.15, (cameraHeight - 0.75) * 0.5));
}
