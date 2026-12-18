import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './vehicle-render.mjs';

test('非表示・遠距離車を除いた描画でも車体色・ブレーキ・位置が対応する',()=>{
  const t=fixture(20), [a,b,c]=t.cars;
  const tick=()=>t.update(1/60,0,{x:0,z:0},[],true);
  for(const car of t.cars) car.hidden=true;
  b.hidden=c.hidden=false;
  b.z=8; c.z=300; b.brake=1;
  t.setColor(b,[1,0,0]);
  tick();
  assert.equal(a.mesh.count,1);
  assert.equal(a.mesh.instanceMatrix.array[14],8);
  const {aCol,aSt}=a.mesh.geometry.attributes;
  assert.equal(aSt.getX(0),1);
  assert.deepEqual([...aCol.array.slice(0,3)],[1,0,0]);
  a.hidden=false; a.z=12; c.z=11; tick();
  assert.equal(a.mesh.count,3);
  assert.deepEqual([...aCol.array.slice(3,6)],[1,0,0]);
  t.setColor(b,[0,1,0]);
  assert.equal(aCol.getY(1),1);
  b.hidden=true; tick();
  assert.equal(a.mesh.count,2);
  assert.equal(a.mesh.instanceMatrix.array[30],11);
});

test('非表示中の再塗装は同じ描画枠の別車に反映されず再表示で復元される',()=>{
  const t=fixture(20), [a,b]=t.cars;
  const tick=()=>t.update(1/60,0,{x:0,z:0},[],true);
  a.z=b.z=0;
  a.hidden=true;
  t.setColor(b,[0,0,1]);
  tick();
  t.setColor(a,[1,0,0]);
  const colors=a.mesh.geometry.attributes.aCol;
  assert.deepEqual([...colors.array.slice(0,3)],[0,0,1]);
  a.hidden=false;
  tick();
  assert.deepEqual([...colors.array.slice(0,6)],[1,0,0,0,0,1]);
  assert.equal(b.idx,1);
});
