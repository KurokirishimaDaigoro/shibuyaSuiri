import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './vehicle-render.mjs';
import {DIMS} from '../../src/cars.js';

for (const fps of [20,30,60]) {
  test(fps+'fpsで停止車に追突せず、前方が空けば再発進する',()=>{
    const traffic=fixture(10);
    traffic.cars.length=2;
    traffic.stopDist=()=>0;
    const [car,lead]=traffic.cars;
    const gaps=[];
    for(const [wid,len] of Object.values(DIMS)) for(const far of [false,true]){
      Object.assign(car,{ai:true,dir:1,s:380,v:13,vmax:13,wid,len,skip:0});
      traffic.place(car);
      Object.assign(lead,{hidden:false,parked:true,x:car.x,z:car.z+(car.len+lead.len)/2+6});
      const focus={x:0,z:far?-250:0};
      const tick=()=>traffic.update(1/fps,0,focus,[],true);
      let gap=6;
      for(let i=0;i<fps*2;i++){
        tick();
        gap=Math.min(gap,lead.z-car.z-(car.len+lead.len)/2);
      }
      gaps.push(gap);
      assert.equal(car.v,0);
      assert.equal(car.brake,1);
      lead.hidden=true;
      for(let i=0;i<fps;i++) tick();
      assert.ok(car.v>2);
    }
    console.log(fps,'minimum gap',Math.min(...gaps),'overlaps',gaps.filter(g=>g<0).length);
    assert.ok(gaps.every(g=>g>=.25-1e-8));
  });
}
