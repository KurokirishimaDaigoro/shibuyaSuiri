import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './vehicle-render.mjs';
import {DIMS} from '../../src/cars.js';

for (const [type,[wid,len]] of Object.entries(DIMS)) {
  test(type+' は車体先端が停止線の手前で止まり、青で再発進する',()=>{
    const traffic=fixture(10);
    traffic.cars.length=1;
    const car=traffic.cars[0], sc=10;
    Object.assign(car.e,{i:0,a:0,b:1});
    const sg={arms:[{ei:0,grp:0,cw:{sc}}]};
    let red=true;
    Object.assign(traffic.W,{nodeSignal:[-1,0], signals:[sg], signalState:()=>({g:[red?2:0,2]})});
    Object.assign(car,{ai:true,dir:1,s:car.e.len-50,v:13,vmax:13,wid,len});
    traffic.place(car);
    const tick=()=>traffic.update(.05,0,{x:0,z:350},[],true);
    for(let i=0;i<400;i++) tick();
    const gap=car.e.len-car.s-len/2-(sc+3.2);
    console.log(type,'front gap (m)',gap.toFixed(3));
    assert.ok(gap>=.225 && gap<.6);
    assert.ok(car.v<.01);
    red=false;
    for(let i=0;i<20;i++) tick();
    assert.ok(car.v>3);
  });
}

test('赤信号の直前で減速中も停止線を越えて再加速しない',()=>{
  const traffic=fixture(10), car=traffic.cars[0];
  traffic.cars.length=1;
  Object.assign(car.e,{i:0,a:0,b:1});
  const sc=10;
  Object.assign(traffic.W,{nodeSignal:[0,-1],signals:[{arms:[{ei:0,grp:0,cw:{sc}}]}],signalState:()=>({g:[2,0]})});
  Object.assign(car,{ai:true,dir:-1,s:car.e.len-sc-3.6-car.len/2-2,v:8,vmax:13});
  traffic.place(car);
  for(let i=0;i<24;i++) traffic.update(.05,0,{x:0,z:-350},[],true);
  const gap=car.e.len-car.s-car.len/2-(sc+3.2);
  console.log('late red gap (m)',gap.toFixed(3));
  assert.ok(gap>=.225);
  assert.equal(car.v,0);
});
