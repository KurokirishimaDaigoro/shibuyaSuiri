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

function drive(hz) {
  const driver = new Driver(world);
  driver.enter(parked());
  const traffic = { cars: [] };
  for (const input of [{ f: true }, { f: true }, { f: true, l: true }, { hb: true }, {}]) {
    for (let i = 0; i < hz; i++) driver.update(1 / hz, input, traffic);
  }
  return driver;
}

test('加速・旋回・サイドブレーキ・惰性走行の5秒間で更新頻度によるずれを抑える', () => {
  const ref = drive(120);
  assert.ok(ref.car.x > 30 && ref.car.h > 2 && ref.v > 10);
  for (const hz of [20, 30, 60, 90, 144]) {
    const d = drive(hz);
    const diff = Math.hypot(d.car.x - ref.car.x, d.car.z - ref.car.z);
    assert.ok(diff < (120 % hz === 0 ? 1e-6 : .25), hz + 'Hz: ' + diff);
    assert.ok(Math.abs(d.car.h - ref.car.h) < .005);
    assert.ok(Math.abs(d.v - ref.v) < .01);
  }
});

test('時間停止中は接触しても動かず、低FPSでも建物判定は前後各1回', () => {
  let calls = 0;
  const driver = new Driver({ R: 1000, collide() { calls++; } });
  driver.enter(parked());
  const other = { ...parked(), rx: 1, x: 1, z: 0 };
  driver.update(0, { f: true }, { cars: [other] });
  assert.equal(driver.car.x, 0);
  assert.equal(other.rx, 1);
  assert.equal(calls, 0);
  driver.update(.05, { f: true }, { cars: [] });
  assert.equal(calls, 2);
});

test('2台の中心が一致しても押し出し方向を失わず分離する',()=>{
  for (const rh of [0,Math.PI/2,Math.PI]){
    const driver=new Driver(world);
    const car={...parked(),rh};
    const other={...parked(),x:0,z:0,parked:true};
    driver.enter(car);
    driver.update(1/60,{}, {cars:[other]});
    const gap=Math.hypot(car.rx-other.rx,car.rz-other.rz);
    assert.ok(gap >= (car.len+other.len)*.28+.6-1e-8, 'gap='+gap);
    assert.equal(driver.v,0);
  }
});

test('側面衝突で壁際の運転車を建物内へ押し込まない', () => {
  for (const hz of [30, 60, 120]) {
    const driver = new Driver({ R: 1000, collide(x,z,r,out) {
      out.hit = x < r;
      out.x = Math.max(x,r);
      out.z = z;
    }});
    const car = { ...parked(), rx: 1 };
    const other = { ...parked(), x: 3, rx: 3, z: 0 };
    driver.enter(car);
    driver.update(1/hz, {}, { cars: [other] });
    const penetration = car.wid * .55 - car.rx;
    assert.ok(penetration <= 1e-8, 'penetration='+penetration);
    assert.ok(other.rx - car.rx >= 2.84 - 1e-8);
  }
});

test('車に押された側も壁を越えず、空いている側に分離する', () => {
  const driver = new Driver({ R: 1000, collide(x,z,r,out) {
    out.hit = x < r;
    out.x = Math.max(x,r);
    out.z = z;
  }});
  const car = { ...parked(), rx: 3 };
  const other = { ...parked(), x: 1, rx: 1, z: 0 };
  driver.enter(car);
  driver.update(1/60, {}, { cars: [other] });
  assert.ok(other.rx >= .99 - 1e-8, 'penetration=' + (.99 - other.rx));
  assert.ok(car.rx - other.rx >= 2.84 - 1e-8);
});

test('両壁の間で分離しきれない場合も壁を優先し、補正回数を制限する', () => {
  let calls = 0;
  const driver = new Driver({ R: 1000, collide(x,z,r,out) {
    calls++;
    out.x = Math.max(r,Math.min(4-r,x));
    out.z = z;
    out.hit = out.x !== x;
  }});
  const car = { ...parked(), rx: 1 };
  const other = { ...parked(), x: 3, rx: 3, z: 0 };
  driver.enter(car);
  for (let i = 0; i < 120; i++) {
    calls = 0;
    driver.update(1/60, {}, { cars: [other] });
    assert.ok(calls <= 8);
    assert.ok(Math.abs(car.rx - .99) < 1e-8);
    assert.ok(Math.abs(other.rx - 3.01) < 1e-8);
    assert.equal(driver.v, 0);
  }
});

for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
  test(`走行範囲の端 ${axis} ${sign} で押し戻しが失われず1回で分離する`, () => {
    const driver = new Driver(world);
    const edge = (world.R - 25) * sign;
    const car = { ...parked(), ['r' + axis]: edge };
    const other = { ...parked(), x: 0, z: 0 };
    other[axis] = other['r' + axis] = edge - sign * 2;
    driver.enter(car);
    driver.update(1/60, {}, { cars: [other] });
    assert.equal(car[axis], edge);
    const gap = Math.abs(car[axis] - other[axis]);
    assert.ok(Math.abs(gap - 2.84) < 1e-8, 'gap=' + gap);
    assert.equal(other['r' + axis], other[axis]);
  });
}

for (const lag of [-0.8, 0.8]) {
  test(`走行車の描画位置と経路位置が${lag}mずれても接触時に飛ばない`, () => {
    const driver = new Driver(world);
    driver.enter(parked());
    const other = { ...parked(), ai: true, s: 10, v: 8, x: 0, z: 2 + lag, rz: 2 };
    driver.update(1/60, {}, { cars: [other] });
    const gap = other.rz - driver.car.rz;
    assert.ok(Math.abs(gap - 2.84) < 1e-8, 'gap=' + gap);
    assert.equal(other.rz, other.z);
    assert.equal(other.v, 0);
  });
}

for (const hz of [20, 30, 60, 120]) {
  test(`${hz}Hz: 走行範囲の端で空転速度が蓄積せず、すぐ反転できる`, () => {
    for (const rh of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
      for (const reverse of [false, true]) {
        const driver = new Driver(world);
        const sign = reverse ? -1 : 1;
        const dx = sign * Math.round(Math.sin(rh)), dz = sign * Math.round(Math.cos(rh));
        const car = {...parked(), rh, rx:975*dx, rz:975*dz};
        driver.enter(car);
        let hits = 0;
        const tick = back => driver.update(1/hz, {f:!back,b:back}, {cars:[]}, () => hits++);
        for (let i=0; i<2*hz; i++) tick(reverse);
        const speed = car.v;
        for (let i=0; i<hz/2; i++) tick(!reverse);
        const retreat = 975 - (car.x*dx + car.z*dz);
        assert.ok(speed < 1e-8 && retreat > .3, JSON.stringify({speed,retreat}));
        assert.equal(hits, 0);
      }
    }
  });
}

test('境界に斜めに入ると外向きの速度だけを止める', () => {
  const driver = new Driver(world);
  const car = {...parked(), rx:975, rh:Math.PI/4};
  driver.enter(car);
  driver.v = 10;
  driver.vx = driver.vz = Math.SQRT1_2 * driver.v;
  driver.update(1/60, {}, {cars:[]});
  assert.equal(car.x, 975);
  assert.equal(driver.vx, 0);
  assert.ok(car.z > .1 && driver.vz > 7);
  assert.equal(car.v, driver.vz);
});
