import type { Vector3 } from "three";

export type TrafficPose = {
  position: Vector3;
  previousPosition: Vector3;
  heading: number;
  previousHeading: number;
  sizeScale: number;
  model: { length: number; width: number; height: number; cabinHeight: number };
};

// Test the whole interpolation interval. Relative centres move linearly, so
// separation on the same side of an axis at both ends lasts the whole tick.
function separated(start: number, end: number, gap: number) {
  return (start >= gap && end >= gap) || (start <= -gap && end <= -gap);
}

function rotationMargin(car: TrafficPose) {
  const angle = Math.abs(car.heading - car.previousHeading);
  if (!angle) return 0;
  const radius = Math.hypot(car.model.length, car.model.width) * 0.5;
  return 2 * radius * Math.abs(Math.sin(angle / 2)) * car.sizeScale;
}

function clearOnAxes(a: TrafficPose, b: TrafficPose, margin: number) {
  const x = Math.cos(a.heading);
  const z = Math.sin(a.heading);
  const dx = b.position.x - a.position.x;
  const dz = b.position.z - a.position.z;
  const px = b.previousPosition.x - a.previousPosition.x;
  const pz = b.previousPosition.z - a.previousPosition.z;
  const cos = Math.abs(Math.cos(b.heading - a.heading));
  const sin = Math.abs(Math.sin(b.heading - a.heading));
  const length = b.model.length * b.sizeScale;
  const width = b.model.width * b.sizeScale;
  return separated(px * x + pz * z, dx * x + dz * z,
    (a.model.length * a.sizeScale + length * cos + width * sin) / 2 + margin + 0.65)
    || separated(pz * x - px * z, dz * x - dx * z,
      (a.model.width * a.sizeScale + width * cos + length * sin) / 2 + margin + 0.1);
}

function conflicts(a: TrafficPose, b: TrafficPose) {
  const dy = a.position.y - b.position.y;
  const py = a.previousPosition.y - b.previousPosition.y;
  const bodies = (a.model.height * a.sizeScale + b.model.height * b.sizeScale) / 2;
  if (Math.min(dy, py) > bodies + b.model.cabinHeight * b.sizeScale ||
      Math.max(dy, py) < -bodies - a.model.cabinHeight * a.sizeScale) return false;
  const margin = rotationMargin(a) + rotationMargin(b);
  return !clearOnAxes(a, b, margin) && !clearOnAxes(b, a, margin);
}

// Two vehicles of radius < 8 m plus two interpolated steps of at most 8 m.
const CELL = 32;
const key = (x: number, z: number) => x * 65536 + z;
const cell = (p: Vector3) => key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));

export class TrafficSpace {
  private cells = new Map<number, Set<TrafficPose>>();

  canPlace(candidate: TrafficPose, self?: TrafficPose) {
    const center = cell(candidate.position);
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        const nearby = this.cells.get(center + key(x, z));
        if (!nearby) continue;
        for (const other of nearby) {
          if (other !== self && conflicts(candidate, other)) return false;
        }
      }
    }
    return true;
  }

  place(car: TrafficPose, destination: Vector3) {
    const from = cell(car.position);
    const to = cell(destination);
    if (from !== to) {
      const old = this.cells.get(from);
      old?.delete(car);
      if (!old?.size) this.cells.delete(from);
    }
    let bucket = this.cells.get(to);
    if (!bucket) this.cells.set(to, bucket = new Set());
    bucket.add(car);
    car.position.copy(destination);
  }
}
