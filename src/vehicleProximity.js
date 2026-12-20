import { canBoard } from './trafficSafety.js';

// Keep a stable nearest-first list without allocating a pair per vehicle per frame.
export function createHeadlightSelector() {
  const nearest = [];
  const distances = new Float64Array(9);
  return (cars, own, x, z) => {
    nearest.length = 0;
    for (const c of cars) {
      if (c === own || c.hidden) continue;
      const dx = c.rx - x, dz = c.rz - z;
      const d = dx * dx + dz * dz;
      if (!(d < 110 * 110) || (nearest.length === 9 && d >= distances[8])) continue;
      let i = Math.min(8, nearest.length);
      while (i > 0 && distances[i - 1] > d) {
        distances[i] = distances[i - 1];
        nearest[i] = nearest[i - 1];
        i--;
      }
      distances[i] = d;
      nearest[i] = c;
    }
    return nearest;
  };
}

export function findExit(car, cars, world) {
  const hx = Math.sin(car.h), hz = Math.cos(car.h);
  const limit = world.R - 25;
  const collision = {};
  // Prefer either door, then the side near each axle, then the ends.
  const side = car.wid / 2 + .8, axle = car.len * .3, end = car.len / 2 + .8;
  for (const [s, f] of [[-side, 0], [side, 0], [-side, -axle], [side, -axle],
    [-side, axle], [side, axle], [0, -end], [0, end]]) {
    const x = car.x + s * hz + f * hx, z = car.z - s * hx + f * hz;
    if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
    world.collide(x, z, .35, collision);
    if (collision.hit || world.buildingAt(x, z)) continue;
    // Cover the gap from the body edge to the landing point, normal to the door or bumper.
    const back = s ? Math.sign(s) : Math.sign(f);
    world.collide(x - .45 * back * (s ? hz : hx), z - .45 * back * (s ? -hx : hz), .35, collision);
    if (collision.hit) continue;
    const blocked = cars.some(other => {
      if (other === car || other.hidden) return false;
      const dx = x - other.rx, dz = z - other.rz;
      // 回転した車体の角まで含む外接円で遠方車を除外。
      const halfLen = other.len / 2 + .35, halfWid = other.wid / 2 + .35;
      if (dx*dx + dz*dz > halfLen*halfLen + halfWid*halfWid) return false;
      const sin = Math.sin(other.rh), cos = Math.cos(other.rh);
      return Math.abs(dx * sin + dz * cos) < halfLen &&
        Math.abs(dx * cos - dz * sin) < halfWid;
    });
    if (!blocked) return { x, z };
  }
  return null;
}

export function nearestBoardable(cars, x, z) {
  let best = null, bestSq = 2.2 * 2.2;
  for (const c of cars) {
    if (!canBoard(c)) continue;
    const dx = x - c.rx, dz = z - c.rz;
    const halfLen = c.len / 2, halfWid = c.wid / 2;
    // Conservative radius avoids trigonometry for distant vehicles.
    const reach = halfLen + halfWid + 2.2;
    if (dx * dx + dz * dz > reach * reach) continue;
    const sin = Math.sin(c.rh), cos = Math.cos(c.rh);
    const front = Math.max(0, Math.abs(dx * sin + dz * cos) - halfLen);
    const side = Math.max(0, Math.abs(dx * cos - dz * sin) - halfWid);
    const distanceSq = front * front + side * side;
    if (distanceSq < bestSq) {
      bestSq = distanceSq;
      best = c;
    }
  }
  return best;
}
