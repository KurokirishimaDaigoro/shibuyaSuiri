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

test('車両の行列・灯火は表示台数ぶんだけ更新し、未描画でも範囲を蓄積しない',()=>{
  const t=fixture(20), [a,b]=t.cars;
  for(const car of t.cars) car.hidden=true;
  const tick=()=>t.update(1/60,0,{x:0,z:0},[],true);
  for(const car of [a,b]){
    car.z=0;
    car.hidden=false;
    car.brake=1;
    tick();
    tick();
    const mesh=a.mesh;
    for(const attr of [mesh.instanceMatrix,mesh.geometry.attributes.aSt]){
      assert.deepEqual(attr.updateRanges,[{start:0,count:mesh.count*attr.itemSize}]);
    }
  }
});

test('灯火が変わらない車種は再送せず、昼夜・制動・点滅の変更は反映',()=>{
  const t=fixture(20), [a]=t.cars;
  for(const car of t.cars) car.hidden=car!==a;
  a.z=0;
  const tick=night=>t.update(1/60,0,{x:0,z:0},[],night);
  const state=a.mesh.geometry.attributes.aSt;
  tick(false);
  const version=state.version;
  assert.equal(t.mat.uniforms.uCarLight.value,.15);
  assert.equal(state.itemSize,2);
  a.z=1;
  tick(false);
  assert.equal(state.version,version);
  tick(true);
  assert.equal(state.version,version);
  assert.equal(t.mat.uniforms.uCarLight.value,1);
  a.brake=1;
  tick(true);
  assert.equal(state.getX(0),1);
  a.blinkOn=-1;
  tick(true);
  assert.equal(state.getY(0),-1);
  assert.equal(state.version,version+2);
});

test('車体色の部分転送は未送信の再塗装と描画枠の詰め直しを両方含む',()=>{
  const t=fixture(220);
  for(const [i,c] of t.cars.entries()){
    c.hidden=i>=4;
    c.z=0;
  }
  const tick=()=>t.update(1/60,0,{x:0,z:0},[],true);
  tick();
  const [a,b,c,d]=t.cars;
  const colors=a.mesh.geometry.attributes.aCol;
  colors.clearUpdateRanges();
  const bytes=()=>4*(colors.updateRanges.length
    ? colors.updateRanges.reduce((n,r)=>n+r.count,0) : colors.array.length);
  t.setColor(d,[0,0,1]);
  assert.equal(bytes(),12);
  assert.deepEqual(colors.updateRanges,[{start:9,count:3}]);
  t.setColor(b,[0,1,0]);
  for(let i=0;i<100;i++) t.setColor(c,[1,0,0]);
  assert.deepEqual(colors.updateRanges,[{start:3,count:9}]);
  colors.clearUpdateRanges();
  t.setColor(a,[0,1,0]);
  b.hidden=true;
  tick();
  assert.deepEqual(colors.updateRanges,[{start:0,count:9}]);
  assert.deepEqual([...colors.array.slice(0,9)],[0,1,0,1,0,0,0,0,1]);
  colors.clearUpdateRanges();
  const version=colors.version;
  tick();
  assert.equal(colors.version,version);
});

test('単独の制動は1台分だけ転送し、未描画の点滅更新も保持する',()=>{
  const t=fixture(220);
  for(const car of t.cars) car.z=0;
  const tick=()=>t.update(1/60,0,{x:0,z:0},[],true);
  tick();
  const state=t.cars[0].mesh.geometry.attributes.aSt;
  state.onUploadCallback();
  t.cars[3].brake=1;
  tick();
  assert.deepEqual(state.updateRanges,[{start:6,count:2}]);
  t.cars[1].blinkOn=-1;
  tick();
  assert.deepEqual(state.updateRanges,[{start:2,count:6}]);
  assert.equal(state.getX(3),1);
  assert.equal(state.getY(1),-1);
});

test('静止車の行列は再送せず、単独移動と未送信の傾き変更をまとめる', () => {
  const t = fixture(20);
  for (const car of t.cars) car.z = 0;
  const tick = () => t.update(1/60,0,{x:0,z:0},[],true);
  const matrix = t.cars[0].mesh.instanceMatrix;
  tick();
  matrix.onUploadCallback();
  const version = matrix.version;
  t.cars[3].brake = 1;
  tick();
  assert.equal(matrix.version, version);
  t.cars[3].x += 2;
  tick();
  assert.deepEqual(matrix.updateRanges,[{start:48,count:16}]);
  t.cars[1].roll = .1;
  tick();
  assert.deepEqual(matrix.updateRanges,[{start:16,count:48}]);
  assert.notEqual(matrix.array[17],0);
  matrix.onUploadCallback();
  t.cars[2].bump = .2;
  tick();
  assert.equal(matrix.array[45], Math.fround(.2));
  assert.deepEqual(matrix.updateRanges,[{start:32,count:16}]);
});
