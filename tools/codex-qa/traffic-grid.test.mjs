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

test('隣の車線から横向きに張り出した駐車バスの側面まで測る',()=>{
  const car={x:30,z:-5,h:0,wid:1.76,len:4.7};
  const bus={x:35,z:9,h:Math.PI/2,wid:2.4,len:10.5,parked:true};
  const t=Object.assign(Object.create(Traffic.prototype),{cars:[car,bus],grid:new Map()});
  t.buildGrid();
  assert.ok(Math.abs(t.ahead(car,[])-(14-1.2-2.35))<1e-8);
  bus.h=0;
  assert.equal(t.ahead(car,[]),40);
});

test('横向きの駐車車両で車長を前後の幅と誤認しない',()=>{
  const car={x:0,z:0,h:0,wid:2,len:4};
  const bus={x:0,z:12,h:Math.PI/2,wid:2.4,len:10.5,parked:true};
  const t=Object.assign(Object.create(Traffic.prototype),{cars:[car,bus],grid:new Map()});
  t.buildGrid();
  assert.ok(Math.abs(t.ahead(car,[])-8.8)<1e-8);
});

test('駐車バスの角度を変え、予測位置の前後1mmで車体の重なりを照合する',async()=>{
  const {occupied}=await import('../../src/trafficSafety.js');
  const car={x:30,z:0,h:0,wid:1.76,len:4.7};
  const bus={z:16,rz:16,wid:2.4,len:10.5,parked:true};
  const t=Object.assign(Object.create(Traffic.prototype),{cars:[car,bus],grid:new Map()});
  for(const side of [-5,-2,0,2,5]){
    bus.x=bus.rx=car.x+side;
    t.buildGrid();
    for(let degree=0;degree<360;degree++){
      bus.h=bus.rh=degree*Math.PI/180;
      const gap=t.ahead(car,[]);
      if(gap===40){
        const extent=Math.abs(Math.sin(bus.h))*5.25+Math.abs(Math.cos(bus.h))*1.2;
        assert.ok(Math.abs(side)>=extent+car.wid/2);
      }else{
        assert.equal(occupied(car,car.x,gap-.001,t.cars),false);
        assert.equal(occupied(car,car.x,gap+.001,t.cars),true);
      }
    }
  }
});

test('同じセル内の移動ではグリッドを再構築せず、入替や駐車変更を反映する',()=>{
  const a={x:1,z:1,h:0,wid:1.76,len:4.7};
  const b={x:6,z:11,h:Math.PI/2,wid:2.4,len:10.5};
  const t=Object.assign(Object.create(Traffic.prototype),{cars:[a,b],grid:new Map()});
  t.buildGrid();
  assert.equal(t.ahead(a,[]),40);
  let clears=0;
  t.grid.clear=function(){clears++; Map.prototype.clear.call(this);};
  b.parked=true;
  b.z+=1;
  t.buildGrid();
  assert.equal(clears,0);
  assert.ok(t.ahead(a,[])<10);
  t.cars[1]={...b,hidden:true};
  t.buildGrid();
  assert.equal(t.ahead(a,[]),40);
  t.cars.length=1;
  t.buildGrid();
  assert.deepEqual([...t.grid.values()],[[a]]);
});

test('区画をまたぐ移動と並べ替えでも古い参照を残さず空の区画を回収する',()=>{
  const cars=[0,1,2,70].map(x=>({x,z:0,h:0,len:4}));
  const t=Object.assign(Object.create(Traffic.prototype),{cars,grid:new Map()});
  t.buildGrid();
  const stable=t.grid.get(0);
  cars[1].x=71;
  t.buildGrid();
  assert.equal(t.grid.get(0),stable);
  assert.equal(stable.length,2);
  cars.reverse();
  cars.pop();
  t.buildGrid();
  assert.deepEqual(new Set([...t.grid.values()].flat()),new Set(cars));
  cars.length=0;
  t.buildGrid();
  assert.equal(t.grid.size,0);
  assert.ok(t.cellPool.every(bucket=>bucket.length===0));
});
