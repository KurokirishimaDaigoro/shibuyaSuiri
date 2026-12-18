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
