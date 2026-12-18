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
  const threshold = a[403];
  for (const rain of [0, 0.35, 1, threshold, threshold - 1e-12, 0.75, 0]) {
    env.rain = rain;
    env.update(0, v, v);
    let count = 0;
    for (let i = 3; i < a.length; i += 4) {
      const accepted = initial[i] <= Math.fround(rain);
      if (accepted) count++;
    }
    assert.equal(g.instanceCount, count);
    for (let i = 0; i < count; i++) assert.ok(a[i*4+3] <= Math.fround(rain));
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
