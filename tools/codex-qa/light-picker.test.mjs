import test from 'node:test';
import assert from 'node:assert/strict';
import { LightPicker } from '../../src/env.js';

test('light candidates reuse storage across movement without stale or reordered entries', () => {
  const lights = Array.from({length:400}, (_,i) => ({
    x:(i%20-10)*5, z:(Math.floor(i/20)-10)*5, y:3,
    r:1, g:1, b:1, i:1, rad:10
  }));
  const picker = new LightPicker(lights);
  const seen = new Set();
  for (let frame = 0; frame < 100; frame++) {
    const x = frame%3;
    const rows = picker.update(x,0,[]);
    assert.equal(rows.length,400);
    for (const row of rows) seen.add(row);
  }
  assert.equal(seen.size,400);
  assert.equal(picker.update(500,500,[]).length,0);
  lights[210].i = 0;
  lights[211].nl = true;
  const rows = picker.update(0,0,[]);
  assert.equal(rows.length,398);
  assert.equal(new Set(rows.map(row => row[1])).size,398);
  assert.deepEqual(rows.slice(0,3).map(row => lights.indexOf(row[1])),[209,190,230]);
  for (const [score,l] of rows) assert.equal(score,Math.hypot(l.x,l.z)-3);
});

test('水平なスポットライトの向きを保ち、停止中も動的ライトを更新する', async () => {
  const { U } = await import('../../src/shaders.js');
  const lamp = { x:0, y:3, z:0, rad:12, i:1, r:1, g:1, b:1 };
  const picker = new LightPicker([lamp], { staticLights:true });
  const beam = { ...lamp, dx:1, dy:0, dz:0, cut:.85 };
  picker.update(0,0,[beam]);
  assert.deepEqual(U.uLD.value[1].toArray(), [1,0,0,.85]);
  beam.x = 5;
  picker.update(0,0,[beam]);
  assert.equal(U.uLP.value[1].x,5);
  picker.update(0,0,[]);
  assert.equal(U.uLC.value[1].x,0);
  assert.equal(picker.update(200,200,[]).length,0);
  assert.equal(picker.update(0,0,[])[0][1],lamp);
});

test('固定光源は同じ視点の間だけ順位を再利用する', t => {
  const picker = new LightPicker([], { staticLights:true });
  const rank = t.mock.method(picker, 'rankLights');
  for (let i = 0; i < 60; i++) picker.update(1,2,[]);
  assert.equal(rank.mock.callCount(),1);
  picker.update(1.01,2,[]);
  picker.update(1.01,2.01,[]);
  assert.equal(rank.mock.callCount(),3);
});
