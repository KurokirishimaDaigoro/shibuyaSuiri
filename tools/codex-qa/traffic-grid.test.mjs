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

test('移動・非表示・離脱を含む200台の前方判定が全車走査と一致する',()=>{
  let seed=19;
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32;
  const cars=Array.from({length:200},(_,i)=>({
    x:rand()*160-80,z:rand()*160-80,h:rand()*Math.PI*2,len:3+rand()*6,hidden:i%9===0
  }));
  const t=Object.assign(Object.create(Traffic.prototype),{cars,grid:new Map()});
  for(let step=0;step<6;step++){
    t.buildGrid();
    for(const car of cars){
      let best=40;
      const sx=Math.sin(car.h),sz=Math.cos(car.h);
      for(const o of cars){
        if(o===car||o.hidden) continue;
        const x=o.x-car.x,z=o.z-car.z,f=x*sx+z*sz;
        if(f>0 && f<=30 && Math.abs(z*sx-x*sz)<=1.7) best=Math.min(best,f-(o.len+car.len)/2);
      }
      assert.equal(t.ahead(car,[]),best);
    }
    for(const c of cars){ c.x+=rand()*10-5; c.z+=rand()*10-5; }
    cars.pop();
  }
});
