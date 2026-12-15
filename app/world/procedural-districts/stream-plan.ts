type Point = { x: number; z: number };
type Candidate = { tileX: number; tileZ: number; distance: number; urgent: boolean };

export const tileKey = (x: number, z: number) => x * 1024 + z;

// Visit only the local square, including a full tile of margin for turns.
// One more tile ahead gives boosted flight extra runway between rebuilds.
export function createStreamPlan(size: number, far: number, extent: Point) {
  const built = new Set<number>();
  const margin = far + size;
  const reach = Math.ceil((margin + size) / size);
  const queue: Candidate[] = [];
  let cursor = 0;
  let x = Infinity, z = Infinity, fx = 0, fz = 0;
  let viewX: number | undefined, viewZ: number | undefined;

  function update(bird: Point, forward: Point, inspection: Point | null) {
    if ((x - bird.x) ** 2 + (z - bird.z) ** 2 < (size / 4) ** 2
      && (fx - forward.x) ** 2 + (fz - forward.z) ** 2 < .25
      && viewX === inspection?.x && viewZ === inspection?.z) return;
    x = bird.x;
    z = bird.z;
    fx = forward.x;
    fz = forward.z;
    viewX = inspection?.x;
    viewZ = inspection?.z;
    queue.length = cursor = 0;

    function collect(center: Point, inspecting: boolean) {
      const cx = Math.round(center.x / size), cz = Math.round(center.z / size);
      for (let tileX = cx - reach; tileX <= cx + reach; tileX++) {
        const tx = tileX * size;
        if (Math.abs(tx) > extent.x + size / 2) continue;
        for (let tileZ = cz - reach; tileZ <= cz + reach; tileZ++) {
          const tz = tileZ * size;
          if (Math.abs(tz) > extent.z + size / 2 || built.has(tileKey(tileX, tileZ))) continue;
          const dx = tx - center.x, dz = tz - center.z;
          const distance = Math.hypot(dx, dz);
          const ahead = inspecting ? 0 : Math.max(0, (dx * fx + dz * fz) / (distance || 1));
          if (distance > margin + size * ahead) continue;
          const urgent = distance <= far + size / 4;
          queue.push({ tileX, tileZ, urgent, distance: urgent ? distance : distance - size * ahead });
        }
      }
    }
    collect(bird, false);
    if (inspection) collect(inspection, true);
    queue.sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.distance - b.distance);
  }

  // Empty plots count as finished too. Overlapping inspection and flight
  // circles can enqueue the same coordinate, but only build it once.
  function markBuilt(tileX: number, tileZ: number) {
    built.add(tileKey(tileX, tileZ));
  }
  function next(allowPrefetch: boolean) {
    while (cursor < queue.length) {
      const tile = queue[cursor];
      if (!allowPrefetch && !tile.urgent) return;
      cursor++;
      if (!built.has(tileKey(tile.tileX, tile.tileZ))) return tile;
    }
  }
  return { update, next, markBuilt };
}
