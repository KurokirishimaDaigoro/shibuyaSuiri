import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { Env } from '../../src/env.js';

test('rain submits exactly the drops accepted by GLSL step, including equal thresholds', () => {
  const env = new Env(new Scene(), 11000);
  const g = env.rainMesh.geometry;
  const a = g.attributes.aR.array;
  const initial = a.slice();
  const v = new Vector3();
  const threshold = Math.fround(g.attributes.aR.getW(100));
  for (const rain of [0, 0.35, 1, threshold, threshold - 1e-12, 0.75, 0]) {
    env.rain = rain;
    env.update(0, v, v);
    let count = 0;
    for (let i = 3; i < a.length; i += 4) {
      const accepted = Math.fround(initial[i] / 65535) <= Math.fround(rain);
      if (accepted) count++;
    }
    assert.equal(g.instanceCount, count);
    for (let i = 0; i < count; i++) assert.ok(Math.fround(g.attributes.aR.getW(i)) <= Math.fround(rain));
    assert.deepEqual(a, initial);
  }
});

test('rain sorting preserves whole drops, stable ties and indices above 65535', async () => {
  const { sortRain } = await import('../../src/env.js');
  for (const n of [0, 1, 7, 65536, 65537]) {
    const data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) data.set([i, -i, i + 1, (i * 7) % 11], i * 4);
    const before = data.slice();
    const order = Array.from({length:n}, (_, i) => i).sort((a,b) => before[a*4+3] - before[b*4+3]);
    sortRain(data);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) assert.equal(data[i*4+j], before[order[i]*4+j]);
    }
  }
});

test('雨粒は四隅を共有し、元の2三角形の頂点順を保つ', () => {
  const g = new Env(new Scene(), 1).rainMesh.geometry;
  assert.equal(g.attributes.position.count, 4);
  assert.deepEqual([...g.toNonIndexed().attributes.position.array], [
    -1,0,0, 1,0,0, 1,1,0, -1,0,0, 1,1,0, -1,1,0
  ]);
});

test('雨粒の属性を1粒8バイトに収め、初期位置の誤差を0.3mm以内に保つ', t => {
  let v = .5;
  t.mock.method(Math, 'random', () => v);
  for (const n of [11000, 22000]) {
    const drops = new Env(new Scene(), n).rainMesh.geometry.attributes.aR;
    assert.equal(drops.array.byteLength, 8 * n);
    assert.equal(drops.normalized, true);
  }
  for (v of [0, .123456, .5, .999999]) {
    const env = new Env(new Scene(), 1);
    const drops = env.rainMesh.geometry.attributes.aR;
    for (const x of [drops.getX(0), drops.getY(0), drops.getZ(0)]) {
      assert.ok(Math.abs(x - v) * 36 < .0003);
    }
    assert.ok(drops.getW(0) > 0 && Math.abs(drops.getW(0) - v) <= 1 / 65535);
  }
});

test('16ビット雨粒は同じ上位バイトへの集中や同値でも元の順を保つ', async () => {
  const { sortRain } = await import('../../src/env.js');
  for (const mask of [255, 65535]) {
    const n = 11000;
    const data = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) data.set([i, 2*i, 3*i, ((i % 5000) * 193) & mask], i*4);
    const ids = Array.from({length:n}, (_,i) => i).sort((a,b) => data[a*4+3] - data[b*4+3]);
    sortRain(data);
    assert.deepEqual(ids, Array.from(data.filter((_,i) => i%4 === 0)));
  }
});

test('雨粒の空区画と128粒の境界で座標と同値の順序を維持する', async () => {
  const { sortRain } = await import('../../src/env.js');
  for (const size of [128, 129]) {
    const rows = Array.from({length: size}, (_, i) => [i, i + 1, i + 2, 65535 - i % 128]);
    rows.splice(1, 0, [201, 202, 203, 128], [1, 2, 3, 0], [204, 205, 206, 128]);
    const data = new Uint16Array(rows.flat());
    sortRain(data);
    assert.deepEqual([...data], rows.sort((a, b) => a[3] - b[3]).flat());
  }
});
