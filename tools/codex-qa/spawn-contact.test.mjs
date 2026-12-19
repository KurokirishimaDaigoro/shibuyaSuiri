import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene} from 'three';
import {World} from '../../src/world.js';
import {Traffic} from '../../src/cars.js';
import {occupied} from '../../src/trafficSafety.js';

// Keep the actual Shibuya road graph without creating the canvas and building data.
class RoadGraph extends World {
  buildGrid() {}
  markUnderpasses() {}
  buildMask() {}
  placePillars() {}
  buildSignals() {}
}
const data=JSON.parse(readFileSync(new URL('../../data/shibuya.json',import.meta.url)));
const world=new RoadGraph({...data,buildings:[]});
for(const count of [220,340]){
  test(`渋谷の初期配置で車体が重ならない（設定${count}台）`,()=>{
    const {cars}=new Traffic(world,new Scene(),count);
    const overlap=cars.filter(c=>occupied(c,c.x,c.z,cars));
    console.log(count,cars.length,overlap.length);
    assert.equal(overlap.length,0);
  });
}

for(const count of [220,340]){
  test(`遠方車両の再配置でも既存の車体を避ける（設定${count}台）`,()=>{
    const traffic=new Traffic(world,new Scene(),count);
    const moved=traffic.cars.filter(c=>Math.hypot(c.x,c.z)>380);
    assert.ok(moved.length>0);
    for(const c of traffic.cars) c.ai=moved.includes(c);
    traffic.update(0,0,{x:0,z:0},[],true);
    for(let i=0;i<2;i++){
      for(const c of moved) c.ai=Math.hypot(c.x,c.z)>380;
      traffic.update(0,0,{x:0,z:0},[],true);
    }
    for(const c of moved) assert.ok(Math.hypot(c.x,c.z)<380);
    const overlap=moved.filter(c=>occupied(c,c.x,c.z,traffic.cars));
    console.log({count,moved:moved.length,overlap:overlap.length});
    assert.equal(overlap.length,0);
  });
}

test('再配置候補がすべて塞がっていたら元の位置と経路を保つ',()=>{
  const traffic=new Traffic(world,new Scene(),220);
  const [car,blocker]=traffic.cars;
  const before={...car};
  let probes=0;
  traffic.place=candidate=>{
    probes++;
    Object.assign(candidate,{x:blocker.rx,z:blocker.rz,h:blocker.rh});
  };
  assert.equal(traffic.spawn(car,0,0,0,1000,true),false);
  assert.ok(probes>0);
  assert.deepEqual(car,before);
});

test('道路抽選は重みの境界を含めて従来と同じ区間を選び、乱数を1回使う',()=>{
  const traffic=new Traffic(world,new Scene(),20);
  // 実際の重みを使い、従来の逐次減算を参照する。
  const weights={trunk:6,primary:6,secondary:4,tertiary:2.5,residential:.6,unclassified:.6,service:.2,living_street:.3};
  const values=traffic.driveEdges.map(e=>e.len*(weights[e.cls]||.5));
  const sum=values.reduce((a,b)=>a+b,0);
  let draws=0;
  for(const u of [0,values[0]/sum,0.999999,...Array.from({length:2048},()=>traffic.R())]){
    traffic.R=()=>{ draws++; return u; };
    let r=u*sum;
    const index=values.findIndex(w=>(r-=w)<=0);
    assert.equal(traffic.pickEdge(),traffic.driveEdges[index<0?0:index]);
  }
  assert.equal(draws,2051);
});
