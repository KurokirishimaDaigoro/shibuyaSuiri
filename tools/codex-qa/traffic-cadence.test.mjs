import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './vehicle-render.mjs';

for (const fps of [20, 30, 60]) {
  test(`遠方車両の3分割更新が${fps}fpsでも全車に回る`, () => {
    const traffic = fixture(6);
    traffic.cars.length = 3;
    traffic.stopDist = () => 0;
    const starts = [226, 260, 294];
    for (const [i, car] of traffic.cars.entries()) {
      Object.assign(car, { ai:true, dir:1, s:380+starts[i], v:10, vmax:10 });
      traffic.place(car);
      car.rx = car.x;
      car.rz = car.z;
    }
    const counts = [0,0,0];
    let maxSkip = 0, maxStep = 0;
    for (let frame=0; frame<60; frame++) {
      const prev = traffic.cars.map(c => c.z);
      traffic.update(1/fps, frame/fps, {x:0,z:0}, [], true);
      traffic.cars.forEach((c,i) => {
        if (c.z > prev[i]) counts[i]++;
        maxStep = Math.max(maxStep, c.z-prev[i]);
        maxSkip = Math.max(maxSkip, c.skip || 0);
      });
    }
    console.log({fps, counts, maxStep, maxSkip});
    assert.deepEqual(counts, [20,20,20]);
    assert.ok(maxSkip <= 2/fps + 1e-9);
    assert.ok(maxStep <= 30/fps + 1e-9);
    traffic.cars.forEach((c,i) => {
      assert.ok(Math.abs(c.z - starts[i] + 10*(c.skip || 0) - 600/fps) < 1e-8);
    });
  });
}

test('再配置した車は前の道路で保留した時間を新しい道路に持ち越さない', () => {
  const traffic = fixture(6);
  traffic.cars.length = 1;
  const car = traffic.cars[0];
  Object.assign(car, {ai:true, skip:.1, x:0, z:390});
  traffic.update(.05, 0, {x:0,z:0}, [], true);
  assert.ok(Math.abs(car.z) < 330);
  assert.equal(car.skip, 0);
  const start = car.s;
  traffic.stopDist = () => 0;
  traffic.update(.05, .05, {x:car.x,z:car.z}, [], true);
  assert.ok(Math.abs(car.s - start - car.v * .05) < 1e-9);
});
