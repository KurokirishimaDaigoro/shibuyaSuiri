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
