import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../src/world.js';
import { Driver, DIMS } from '../../src/cars.js';
import { advanceNPC } from '../../src/trafficSafety.js';
import { T } from '../../src/tuning.js';

function setup(type,h,side,along=0) {
  const [wid,len] = DIMS[type];
  const x=-.06, z=0, fx=Math.sin(h), fz=Math.cos(h);
  const pillar=[x+side*fz+along*fx,z-side*fx+along*fz];
  const w=Object.create(World.prototype);
  w.R=128;
  w.road=()=>1;
  w.buildings=w.underpasses=[{i:0,m:5.5,x0:0,x1:12,z0:-8,z1:8,pil:[pillar]}];
  w.buildGrid();
  const car={x,z,rx:x,rz:z,h,rh:h,wid,len,type,v:0};
  return {w,car,pillar};
}

for (const type of ['bus','truck','sedan','kei']) {
  test(type+' 側面の柱を運転車とNPCの両方で検出',()=>{
    const side=DIMS[type][0]/2;
    for (const h of [0,Math.PI/4]) {
      const {w,car,pillar}=setup(type,h,side);
      const traffic={cars:[car]};
      assert.equal(advanceNPC(car,1/60,traffic,w,{},h),false);
      const driver=new Driver(w);
      driver.enter(car);
      driver.update(1/60,{},traffic);
      const clearance=(pillar[0]-car.x)*Math.cos(h)-(pillar[1]-car.z)*Math.sin(h);
      assert.ok(clearance>=side+T.under.pillarW/2-1e-8);
    }
  });
}
test('バス側面から離れた柱で通行を妨げない',()=>{
  const {w,car}=setup('bus',0,2);
  assert.ok(advanceNPC(car,1/60,{cars:[car]},w,{},0));
});

test('斜めに停車して接触を解消した後は再衝突しない',()=>{
  for (let i=0;i<=90;i++) {
    const {w,car}=setup('bus',i*Math.PI/180,1.2);
    const driver=new Driver(w);
    driver.enter(car);
    const fx=Math.sin(car.h), fz=Math.cos(car.h);
    const first=driver.resolveWalls(car.x,car.z,car,fx,fz);
    assert.ok(first.hit);
    assert.equal(driver.resolveWalls(first.x,first.z,car,fx,fz).hit,false);
  }
});

for (const type of ['bus','truck','sedan','kei']) {
  test(type+' 前後の角に接する柱を押し戻し、隙間のある柱は避けない',()=>{
    const [width,length]=DIMS[type];
    for (const sign of [-1,1]) for (const h of [0, Math.PI/4]) {
      for (const gap of [.25,.35]) {
        const {w,car}=setup(type,h,width/2+gap,sign*(length/2+gap));
        const hit = gap * Math.SQRT2 < T.under.pillarW/2;
        assert.equal(advanceNPC(car,1/60,{cars:[car]},w,{},h),!hit);
        const driver=new Driver(w);
        const fx=Math.sin(h), fz=Math.cos(h);
        const first=driver.resolveWalls(car.x,car.z,car,fx,fz);
        assert.equal(first.hit,hit);
        assert.equal(driver.resolveWalls(first.x,first.z,car,fx,fz).hit,false);
      }
    }
  });
}

test('グリッド境界をまたぐ柱も検出し、マップ変更後は旧配置を使わない',()=>{
  const {w,car,pillar}=setup('bus',0,1.2);
  assert.notEqual(w.gi(car.x),w.gi(pillar[0]));
  const driver=new Driver(w);
  assert.ok(driver.resolveWalls(car.x,car.z,car,0,1).hit);
  w.buildings=w.underpasses=[{...w.buildings[0],pil:[[10,0]]}];
  w.buildGrid();
  assert.equal(driver.resolveWalls(car.x,car.z,car,0,1).hit,false);
});

test('バスの側面と後端が別々の柱に触れても次フレームに食い込みを残さない',()=>{
  for (let degree=0; degree<360; degree++) {
    const h=degree*Math.PI/180;
    const {w,car}=setup('bus',h,1.55,1);
    const fx=Math.sin(h), fz=Math.cos(h);
    w.underpasses[0].pil.push([car.x-5.55*fx,car.z-5.55*fz]);
    const driver=new Driver(w);
    const first=driver.resolveWalls(car.x,car.z,car,fx,fz);
    assert.ok(first.hit);
    assert.equal(driver.resolveWalls(first.x,first.z,car,fx,fz).hit,false);
  }
});
