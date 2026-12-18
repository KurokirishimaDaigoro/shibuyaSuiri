import test from 'node:test';
import assert from 'node:assert/strict';
import { Traffic } from '../../src/cars.js';

test('30m以内の停止車をセル境界、斜め方向、負座標でも検出する',()=>{
  for(const h of [0,Math.PI/4,Math.PI/2,Math.PI]){
    const car={x:11,z:-1,h,len:4};
    const ahead={x:car.x+25*Math.sin(h),z:car.z+25*Math.cos(h),len:4,parked:true};
    const t=Object.assign(Object.create(Traffic.prototype),{cars:[car,ahead],grid:new Map()});
    t.buildGrid();
    assert.ok(Math.abs(t.ahead(car,[])-21)<1e-8);
    ahead.z+=100;
    t.buildGrid();
    assert.equal(t.ahead(car,[]),40);
  }
});
