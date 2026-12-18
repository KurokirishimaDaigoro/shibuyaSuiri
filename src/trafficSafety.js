import { T } from './tuning.js';

// Project both vehicle rectangles onto the axes of each body.
export function occupied(c, x, z, cars) {
  const a = Math.sin(c.h), b = Math.cos(c.h);
  for (const o of cars) {
    if (o === c || o.hidden) continue;
    const dx = o.rx - x, dz = o.rz - z;
    if (dx * dx + dz * dz > (c.len + o.len) ** 2) continue;
    const s = Math.sin(o.rh), t = Math.cos(o.rh);
    const cos = Math.abs(a*s + b*t), sin = Math.abs(a*t - b*s);
    if (2*Math.abs(dx*a + dz*b) >= c.len + o.len*cos + o.wid*sin ||
        2*Math.abs(dx*b - dz*a) >= c.wid + o.wid*cos + o.len*sin ||
        2*Math.abs(dx*s + dz*t) >= o.len + c.len*cos + c.wid*sin ||
        2*Math.abs(dx*t - dz*s) >= o.wid + c.wid*cos + c.len*sin) continue;
    return true;
  }
  return false;
}

// 前後の円の間にある柱を、車軸に沿った線分への投影で検出する。
// 戻り値は車体の右方向に必要な補正量。前後端は既存の壁判定が担当。
export function pillarShift(world, car, x, z, fx, fz) {
  if (!world.underpasses?.length) return 0;
  const half = car.len * .3;
  const clearance = car.wid * .55 + T.under.pillarW / 2;
  const rx = Math.abs(fx) * half + clearance;
  const rz = Math.abs(fz) * half + clearance;
  const left = world.gi(x-rx), right = world.gi(x+rx);
  const top = world.gi(z-rz), bottom = world.gi(z+rz);
  let shift = 0;
  for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
    for (const id of world.grid[j * world.GN + i]) {
      const pillars = world.buildings[id].pil;
      if (!pillars) continue;
      for (const q of pillars) {
        const dx = q[0]-x, dz = q[1]-z;
        if (Math.abs(dx*fx + dz*fz) > half) continue;
        const side = dx*fz - dz*fx;
        if (Math.abs(side) >= clearance - 1e-8) continue;
        const correction = side >= 0 ? side-clearance : side+clearance;
        if (Math.abs(correction) > Math.abs(shift)) shift = correction;
      }
    }
  }
  return shift;
}

export function advanceNPC(c, dt, traffic, world, col, previousHeading) {
  const dx = Math.sin(c.h), dz = Math.cos(c.h);
  const x = c.x + dx*c.v*dt, z = c.z + dz*c.v*dt;
  let blocked = occupied(c, x, z, traffic.cars);
  if (!blocked && world.road(c.x,c.z) > T.driving.roadMin && world.road(x,z) <= T.driving.roadMin) {
    blocked = true;
  }
  if (!blocked && pillarShift(world, c, x, z, dx, dz)) blocked = true;
  for (const offset of [-.3, .3]) {
    if (blocked) break;
    world.collide(x + dx*c.len*offset, z + dz*c.len*offset, c.wid*.55, col);
    blocked = col.hit;
  }
  if (blocked) {
    c.h = previousHeading;
    c.brake = 1;
    c.v = 0;
  } else {
    c.x = x;
    c.z = z;
  }
  return !blocked;
}

export function canBoard(c) {
  return !c.npc && !c.hidden && !c.mission;
}
