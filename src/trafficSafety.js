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

// Static pillars are placed once per map. Index each centre in just one cell.
const pillarGrids = new WeakMap();
function indexPillars(world) {
  const cells = new Map();
  for (const building of world.underpasses) {
    for (const q of building.pil || []) {
      const cell = world.gi(q[1]) * world.GN + world.gi(q[0]);
      if (!cells.has(cell)) cells.set(cell, []);
      cells.get(cell).push(q);
    }
  }
  pillarGrids.set(world.underpasses, cells);
  return cells;
}

// Check pillars against the oriented body, including the corners outside the axle circles.
// NPCs only need a yes/no answer. Drivers reuse the wall contact scratch object.
export function pillarContact(world, car, x, z, fx, fz, out) {
  if (!world.underpasses?.length) return false;
  const half = car.len / 2, width = car.wid / 2, radius = T.under.pillarW / 2;
  const rx = Math.abs(fx) * half + Math.abs(fz) * car.wid * .55 + radius;
  const rz = Math.abs(fz) * half + Math.abs(fx) * car.wid * .55 + radius;
  const left = world.gi(x-rx), right = world.gi(x+rx);
  const top = world.gi(z-rz), bottom = world.gi(z+rz);
  const cells = pillarGrids.get(world.underpasses) || indexPillars(world);
  let deepest = 0;
  for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
    const pillars = cells.get(j * world.GN + i);
    if (!pillars) continue;
    for (const q of pillars) {
      const dx = q[0]-x, dz = q[1]-z;
      const along = dx*fx + dz*fz, side = dx*fz - dz*fx;
      // Keep the original side clearance between the axles.
      const w = Math.abs(along) <= car.len * .3 ? car.wid * .55 : width;
      const a = Math.abs(along) - half, b = Math.abs(side) - w;
      if (a >= radius || b >= radius) continue;
      let forward = 0, lateral = 0, depth;
      if (a > 0 && b > 0) {
        const distance = Math.sqrt(a*a + b*b);
        depth = radius - distance;
        forward = a / distance;
        lateral = b / distance;
      } else {
        depth = radius - Math.max(a,b);
        if (a > b) forward = 1;
        else lateral = 1;
      }
      if (depth <= deepest + 1e-8) continue;
      if (!out) return true;
      deepest = depth;
      forward *= along >= 0 ? -depth : depth;
      lateral *= side >= 0 ? -depth : depth;
      out.x = x + forward*fx + lateral*fz;
      out.z = z + forward*fz - lateral*fx;
    }
  }
  return deepest > 0;
}

export function advanceNPC(c, dt, traffic, world, col, previousHeading) {
  const dx = Math.sin(c.h), dz = Math.cos(c.h);
  const x = c.x + dx*c.v*dt, z = c.z + dz*c.v*dt;
  let blocked = occupied(c, x, z, traffic.cars);
  if (!blocked && world.road(c.x,c.z) > T.driving.roadMin && world.road(x,z) <= T.driving.roadMin) {
    blocked = true;
  }
  if (!blocked && pillarContact(world, c, x, z, dx, dz)) blocked = true;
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
