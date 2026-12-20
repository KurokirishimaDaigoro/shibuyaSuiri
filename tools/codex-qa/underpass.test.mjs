import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../../src/world.js';

function fixture(){
  const w=Object.create(World.prototype);
  w.R=64;
  w.buildings=[0,12].map((x,i)=>({i,m:0,h:12,x0:x,z0:0,x1:x+10,z1:10,p:[x,0,x+10,0,x+10,10,x,10]}));
  w.edges=[{cls:'footway',pts:[5,-2,5,12]},{drive:true,elev:true,pts:[17,-2,17,12]}];
  w.buildGrid();
  w.markUnderpasses();
  return w;
}

test('地上の歩道は端から端まで通れ、高架下にある別棟は壁を維持',()=>{
  const w=fixture();
  for(let i=-20;i<=120;i++){
    assert.equal(w.collide(5,i/10,.35,{}).hit,false);
  }
  assert.ok(w.buildingAt(5,5,4));
  assert.ok(w.collide(16,-.1,.35,{}).hit);
});

test('柱の中心と重なっても円の外に押し出す',()=>{
  const w=fixture();
  w.buildings[0].pil=[[1,1]];
  for(const r of [.35,1.32]){
    const out=w.collide(1,1,r,{});
    assert.ok(out.hit);
    assert.ok(Math.hypot(out.x-1,out.z-1)>=r+.45-1e-8);
  }
});

test('2m未満の歩道リンクでも両端の間にある建物下を通れる', () => {
  const w = Object.create(World.prototype);
  w.R = 64;
  w.buildings = [{i:0, m:0, h:9, x0:0, x1:10, z0:0, z1:1,
    p:[0,0,10,0,10,1,0,1]}];
  w.edges = [{cls:'footway', pts:[5,-.4,5,1.4]}];
  w.buildGrid();
  w.markUnderpasses();
  for (let i=-4; i<=14; i++) assert.equal(w.collide(5,i/10,.35,{}).hit, false);
  assert.ok(w.buildingAt(5,.5,5));
});
