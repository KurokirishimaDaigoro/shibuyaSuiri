import test from 'node:test';
import assert from 'node:assert/strict';
import { Driver } from '../../src/cars.js';

const world = { R: 1000, collide(x, z, r, out) { out.hit = false; } };
const parked = () => ({ rx: 0, rz: 0, rh: 0, v: 0, len: 4, wid: 1.8 });

for (const hz of [30, 60, 120]) {
  test(hz + 'Hz: 走行後に別の停車車両へ乗り換えても滑らない', () => {
    const driver = new Driver(world);
    driver.enter(parked());
    const run = inp => {
      for (let i = 0; i < hz; i++) driver.update(1 / hz, inp, { cars: [] });
    };
    run({ f: true, l: true });
    assert.ok(driver.v > 9 && driver.car.z > 0);
    driver.exit();
    driver.enter(parked());
    run({});
    assert.deepEqual([driver.car.x, driver.car.z], [0, 0]);
  });
}
