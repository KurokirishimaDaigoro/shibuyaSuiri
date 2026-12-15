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

export function advanceNPC(c, dt, traffic, world, col, previousHeading) {
  const dx = Math.sin(c.h), dz = Math.cos(c.h);
  const x = c.x + dx*c.v*dt, z = c.z + dz*c.v*dt;
  let blocked = occupied(c, x, z, traffic.cars);
  if (!blocked && world.road(c.x,c.z) > T.driving.roadMin && world.road(x,z) <= T.driving.roadMin) {
    blocked = true;
  }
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
