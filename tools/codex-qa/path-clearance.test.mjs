import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Player} from '../../src/player.js';
import {World, WALK} from '../../src/world.js';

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

test('移動範囲内で壁に触れる歩道区間を20・60fpsで往復できる', () => {
  const w = new CollisionMap(JSON.parse(readFileSync(new URL('../../data/shibuya.json', import.meta.url))));
  const limit = w.R - 25;
  const point = {}, contact = {};
  let checked = 0;
  for (const edge of w.edges) {
    if (edge.elev || !WALK.has(edge.cls)) continue;
    for (let s = 0; s < edge.len; s += .1) {
      const {x,z} = w.edgePoint(edge,s,point);
      if (!w.collide(x,z,.35,contact).hit) continue;
      const a = w.edgePoint(edge,s-1.5,{}), b = w.edgePoint(edge,s+1.5,{});
      if ([a,b,point].some(p => Math.max(Math.abs(p.x),Math.abs(p.z)) > limit)) continue;
      for (const [start,end] of [[a,b],[b,a]]) for (const fps of [20,60]) {
        const player = Object.assign(Object.create(Player.prototype), {
          x:start.x, z:start.z, h:Math.atan2(end.x-start.x,end.z-start.z),
          speed:0, y:0, vy:0, speedMul:1, col:{}, animate() {},
        });
        for (let i=0; i<3*fps; i++) {
          const dx = end.x-player.x, dz = end.z-player.z;
          if (Math.hypot(dx,dz)<.4) break;
          player.update(1/fps,{f:true},Math.atan2(dx,dz)+Math.PI,w,[]);
        }
        assert.ok(Math.hypot(end.x-player.x,end.z-player.z)<.4, JSON.stringify({edge:edge.i,s,fps,start}));
        checked++;
      }
    }
  }
  console.log({checked});
});
