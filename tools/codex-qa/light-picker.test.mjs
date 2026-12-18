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
