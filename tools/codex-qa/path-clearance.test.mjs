import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Player} from '../../src/player.js';
import {World} from '../../src/world.js';

class CollisionMap extends World {
  buildMask() {}
  placePillars() {}
  buildSignals() {}
}

test('南東の歩道を両方向に通れ、両側の建物には入れない', () => {
  const w = new CollisionMap(JSON.parse(readFileSync(new URL('../../data/shibuya.json', import.meta.url))));
  const path = w.edges.find(e => e.cls === 'path' && Math.hypot(e.pts[0]-433.1,e.pts[1]-819)<.01);
  assert.ok(path);
  for (const dir of [1,-1]) {
    const start = dir > 0 ? 0 : path.len;
    const a = w.edgePoint(path,start,{});
    const goal = w.edgePoint(path,path.len-start,{});
    const h = Math.atan2(goal.x-a.x,goal.z-a.z);
    for (const fps of [20, 60]) {
      const player = Object.assign(Object.create(Player.prototype), {
        x:a.x, z:a.z, y:0, vy:0, h, speed:0, speedMul:1, col:{}, animate() {},
      });
      let remaining = path.len;
      for (let i=0; i<fps*7 && remaining>.15; i++) {
        player.update(1/fps, {f:true}, h+Math.PI, w, []);
        remaining = Math.hypot(goal.x-player.x,goal.z-player.z);
      }
      assert.ok(remaining < .15, JSON.stringify({dir,fps,remaining}));
    }
  }
  const {x,z,dx,dz} = w.edgePoint(path,7,{});
  for (const side of [-1,1]) assert.ok(w.buildingAt(x+dz*side,z-dx*side));
});
