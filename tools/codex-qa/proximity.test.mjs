import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeadlightSelector, findExit, nearestBoardable } from '../../src/vehicleProximity.js';

const car = { x: 0, z: 0, h: 0, wid: 2, len: 4 };
const world = {
  R: 100, buildingAt: () => false,
  collide(x, z, radius, out) { out.hit = false; }
};

test('左側が壁なら右側、両脇が塞がれば車体後方に降りる', () => {
  const wall = { ...world, collide(x, z, radius, out) { out.hit = x - radius < -2; } };
  assert.deepEqual(findExit(car, [car], wall), { x: 1.8, z: 0 });
  const neighbor = { rx: 1.9, rz: 0, rh: 0, len: 5, wid: 1.8 };
  assert.deepEqual(findExit(car, [car, neighbor], wall), { x: 0, z: -2.8 });
});

test('マップ外と全方向が塞がれた地点には降りない', () => {
  assert.equal(findExit({ ...car, x: -75 }, [], world).x, -73.2);
  assert.equal(findExit(car, [], { ...world, buildingAt: () => true }), null);
});

test('車の向きに合わせて降車位置を回転する', () => {
  const pos = findExit({ ...car, h: Math.PI / 2 }, [], world);
  assert.ok(Math.abs(pos.x) < 1e-10);
  assert.equal(pos.z, 1.8);
});

test('近い9台は従来の距離ソートと一致し、同距離の順序も維持する', () => {
  const select = createHeadlightSelector();
  const cars = Array.from({length: 380}, (_, i) => ({
    rx: i * 47 % 401 - 200, rz: i * 37 % 393 - 196, hidden: i % 13 === 0
  }));
  for (let x = -300; x < 300; x += 3) {
    const dist = c => Math.hypot(c.rx - x, c.rz - 10);
    const expected = cars.filter(c => !c.hidden && c !== cars[1] && dist(c) < 110)
      .sort((a,b) => dist(a) - dist(b)).slice(0,9);
    assert.deepEqual(select(cars, cars[1], x, 10), expected);
  }
  const ties = Array.from({length: 12}, (_, id) => ({ rx: 0, rz: 1, id }));
  assert.deepEqual(select(ties, null, 0, 0), ties.slice(0,9));
  assert.deepEqual(select([{rx:110, rz:0}], null, 0, 0), []);
});

test('非表示車は降車を妨げず、同じ場所の表示車は避ける', () => {
  const other = { rx: -1.8, rz: 0, rh: 0, wid: 2, len: 4, hidden: true };
  assert.deepEqual(findExit(car, [car, other], world), { x: -1.8, z: 0 });
  other.hidden = false;
  assert.deepEqual(findExit(car, [car, other], world), { x: 1.8, z: 0 });
});

test('斜めのバスの角も検出し、遠方340台の向きは参照しない', () => {
  let reads = 0;
  const distant = Array.from({length:340}, (_,i) => ({
    rx:20+i, rz:0, len:4, wid:2, get rh(){ reads++; return 0; }
  }));
  const h = Math.PI/4;
  const bus = { rx:-1.8-6.9*Math.SQRT1_2, rz:-4.1*Math.SQRT1_2,
    rh:h, wid:2.4, len:10.5 };
  assert.deepEqual(findExit(car, [...distant,bus], world), {x:1.8,z:0});
  assert.equal(reads,0);
});

const bus = {rx:0, rz:0, rh:0, len:10.5, wid:2.4};
test('バス側面から4.8m離れた歩行者に乗車を提示しない', () => {
  assert.equal(nearestBoardable([bus],6,0),null);
  assert.equal(nearestBoardable([{...bus,rh:Math.PI/2}],0,6),null);
  assert.equal(nearestBoardable([bus],0,7.4),bus);
});

test('横のバスより近い軽自動車を選び、乗車対象外と同距離の順序を守る', () => {
  const kei = {rx:5,rz:0,rh:0,wid:1.48,len:3.4};
  assert.equal(nearestBoardable([bus,kei],3.3,0),kei);
  assert.equal(nearestBoardable([bus,{...kei,npc:true}],3.3,0),bus);
  assert.equal(nearestBoardable([kei,{...kei}],5,0),kei);
});

test('車体角からの斜距離と2.2mの境界を判定する', () => {
  const c = {...bus,wid:2,len:4};
  assert.equal(nearestBoardable([c],2.5,3.5),c);
  assert.equal(nearestBoardable([c],2.6,3.6),null);
  assert.equal(nearestBoardable([c],3.2,0),null);
});

test('降車地点が空いていても車体と歩行者の間の薄い壁を越えない', async () => {
  const { World } = await import('../../src/world.js');
  for (const h of [0, Math.PI / 2]) {
    const w = Object.create(World.prototype);
    w.R = 100;
    const p = [-1.3,-4, -1.1,-4, -1.1,4, -1.3,4];
    if (h) for (let i=0; i<p.length; i+=2) [p[i],p[i+1]] = [p[i+1],-p[i]];
    w.buildings = [{i:0, m:0, h:8, p, x0:-4, x1:4, z0:-4, z1:4}];
    w.buildGrid();
    const exit = findExit({...car,h}, [], w);
    assert.ok(exit.x * Math.cos(h) - exit.z * Math.sin(h) > 1.7);
  }
});
