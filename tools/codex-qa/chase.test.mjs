// Node >= 22.12. Use the real mission and traffic logic, without a browser/GPU.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, InstancedBufferAttribute } from 'three';
import { Mission } from '../../src/mission.js';
import { Traffic } from '../../src/cars.js';

function car(rx = 150, options = {}) {
  return {
    rx, x: rx, rz: 0, z: 0, h: 0, rh: 0, s: 0, v: 0, vmax: 12, idx: 0,
    ai: true, type: 'sedan', col: [.2, .3, .4], e: { cls: 'primary', w: 6, len: 500 },
    mesh: { count: 0, instanceMatrix: new InstancedBufferAttribute(new Float32Array(16),16), setMatrixAt() {}, geometry: { attributes: { aCol: new InstancedBufferAttribute(new Float32Array(3),3), aSt: new InstancedBufferAttribute(new Float32Array(2),2) } } },
    ...options,
  };
}

function fixture(t, cars = [car()]) {
  const elements = new Map();
  const get = selector => {
    if (!elements.has(selector)) elements.set(selector, { style: {}, classList: { toggle() {} } });
    return elements.get(selector);
  };
  const previous = globalThis.document;
  globalThis.document = { querySelector: get };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  // One straight road with no junctions; keep Traffic.update and collision logic.
  const traffic = Object.assign(Object.create(Traffic.prototype), {
    mat: { uniforms: { uCarLight: { value: 1 } } },
    cars, grid: new Map(), types: Object.keys(cars), meshes: cars.map(c=>c.mesh), stopDist: () => 0,
    place(c) { c.z = c.s; },
    setColor(c, color) { c.display = [...color]; },
  });
  const mission = new Mission(new Scene(), traffic, {
    banner(title, sub, type) { events.push(type); },
    burst() { events.push('burst'); },
    slowmo() { events.push('slowmo'); },
  });
  const update = (dt, x = 0, driving = false) => mission.update(dt, x, 0, driving);
  return { mission, traffic, events, get, update };
}

test('4秒で開始し対象外の車を除いて150mに近い車を選ぶ', t => {
  const target = car(146, { type: 'kei', e: { cls: 'residential', w: 8 } });
  const { mission, update, get } = fixture(t, [
    car(150, { parked: true }), car(150, { ai: false }), car(150, { type: 'bus' }),
    car(150, { e: { cls: 'service', w: 7 } }), car(165), target,
  ]);
  update(3.5);
  assert.equal(mission.state, 'wait');
  update(.5);
  assert.equal(mission.car, target);
  assert.equal(mission.time, 95);
  assert.equal(get('#mission').hidden, false);
  assert.deepEqual(target.display, [1, .72, .02]);
  assert.ok(target.mission && target.ignoreRed);
});

test('90m以内しかいなければラウンドを消費せず2秒後に再探索', t => {
  const { mission, traffic, update } = fixture(t, [car(90)]);
  update(4);
  assert.equal(mission.round, 0);
  traffic.cars.push(car(91));
  update(1.5);
  assert.equal(mission.state, 'wait');
  update(.5);
  assert.equal(mission.round, 1);
});

for (const [driving, radius] of [[false, 3.5], [true, 7]]) {
  test((driving ? '車' : '徒歩') + 'の境界距離、報酬の一回性、車体色の復元', t => {
    const { mission, update, events, get } = fixture(t);
    update(4);
    const target = mission.car;
    update(.5, 150 - radius, driving);
    assert.equal(mission.state, 'active');
    assert.equal(mission.marker.visible, true);
    update(.5, 150 - radius + .01, driving);
    assert.equal(mission.state, 'success');
    assert.equal(mission.marker.visible, false);
    assert.equal(get('#mission').hidden, true);
    update(1, 150, driving);
    assert.equal(mission.reward, 17400);
    assert.deepEqual(events, ['start', 'win', 'burst', 'slowmo']);
    t.mock.timers.tick(3500);
    assert.deepEqual(target.display, target.col);
    assert.equal(target.mission, false);
    assert.equal(target.ignoreRed, false);
    assert.equal(target.boost, 1);
    update(6);
    assert.equal(mission.round, 2);
    assert.equal(mission.time, 90);
  });
}

test('時間切れ後は報酬なし、5秒後に再開し制限時間は70秒が下限', t => {
  const { mission, update, events, get } = fixture(t);
  update(4);
  for (const seconds of [95, 90, 85, 80, 75, 70, 70]) {
    assert.equal(mission.time, seconds);
    update(seconds);
    t.mock.timers.tick(1);
    assert.equal(mission.state, 'fail');
    assert.equal(get('#mTime').textContent, '00:00');
    assert.equal(mission.reward, 0);
    assert.equal(mission.car.mission, false);
    update(4.5);
    assert.equal(mission.state, 'fail');
    update(.5);
  }
  assert.equal(events.filter(type => type === 'lose').length, 7);
});

test('追跡成功した停止車は直後の1秒間に再加速しない', t => {
  const { mission, traffic, update } = fixture(t);
  update(4);
  update(.01, 149, true);
  assert.equal(mission.state, 'success');
  const c = mission.car;
  for (let i = 0; i < 60; i++) traffic.update(1 / 60, i / 60, { x: 150, z: 0 }, [], true);
  t.diagnostic('1秒後の速度 ' + c.v.toFixed(2) + ' m/s、移動量 ' + c.s.toFixed(2) + ' m');
  assert.equal(c.v, 0);
  assert.equal(c.s, 0);
});

for (const hz of [30, 60, 120]) {
  test(hz + 'Hz: 走行中の対象車は減速し、停止指示の終了後に再発進', t => {
    const { mission, traffic, update } = fixture(t);
    update(4);
    const target = mission.car;
    target.v = 12;
    update(.01, 149, true);
    const step = () => traffic.update(1 / hz, 0, { x: 150, z: 0 }, [], true);
    step();
    assert.ok(target.v < 12 && target.v > 0);
    for (let i = 1; i < 2 * hz; i++) step();
    assert.equal(target.v, 0);
    const stopped = target.s;
    // The visual cleanup uses wall time; gameplay can be slower during the win effect.
    t.mock.timers.tick(3500);
    for (let i = 0; i < hz; i++) step();
    assert.equal(target.s, stopped);
    assert.equal(target.v, 0);
    for (let i = 0; i < 3; i++) step();
    assert.ok(target.v > 0);
    assert.ok(target.s > stopped);
  });
}

test('通常車と時間切れになった車は停止しない', t => {
  const { mission, traffic, update } = fixture(t);
  const c = traffic.cars[0];
  traffic.update(.05, 0, { x: 150, z: 0 }, [], true);
  assert.ok(c.v > 0);
  const before = c.v;
  update(4);
  update(96);
  assert.equal(mission.state, 'fail');
  t.mock.timers.tick(1);
  traffic.update(.05, 0, { x: 150, z: 0 }, [], true);
  assert.ok(c.v > before);
});
