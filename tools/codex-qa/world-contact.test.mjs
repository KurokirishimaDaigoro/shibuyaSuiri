import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../../src/world.js';

function fixture(x,z) {
  const world = Object.create(World.prototype);
  world.R = 64;
  world.buildings = [{i:0,m:0,h:10,x0:x,z0:z,x1:x+4,z1:z+4,
    p:[x,z,x+4,z,x+4,z+4,x,z+4]}];
  world.buildGrid();
  return world;
}

for (const r of [.35, 1.32, 2]) {
  test('隣のセルにある壁と角も円の半径内なら検出 r='+r, () => {
    const w = fixture(.05,.05);
    for (const [x,z] of [[-.1,2],[2,-.1],[-.1,-.1]]) {
      const result = w.collide(x,z,r,{});
      assert.ok(result.hit);
      assert.ok(Math.abs(Math.hypot(Math.min(0,result.x-.05),Math.min(0,result.z-.05))-r)<1e-8);
      assert.equal(w.buildingAt(x,z),null);
    }
    assert.equal(w.collide(-r,2,r,{}).hit,false);
  });
}

test('壁の線上で中心が一致しても外側に分離する', () => {
  for (const reverse of [false,true]) {
    const w = fixture(0,0);
    if (reverse) w.buildings[0].p = [0,0,0,4,4,4,4,0];
    for (const [x,z,dx,dz] of [[0,2,-1,0],[4,2,1,0],[2,0,0,-1],[2,4,0,1]]) {
      const p = w.collide(x,z,.35,{});
      assert.ok(Math.abs(p.x-x-dx*.35)<1e-8 && Math.abs(p.z-z-dz*.35)<1e-8);
    }
  }
});

test('非接触時は同一セルを再検索しない', () => {
  const w = fixture(0,0);
  let calls = 0;
  const original = w.near.bind(w);
  w.near = (...args) => { calls++; return original(...args); };
  assert.equal(w.collide(8,8,.35,{}).hit,false);
  assert.equal(calls,1);
});
