import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pedGeometry} from '../../src/peds.js';

test('群衆の位置・法線・関節を維持して頂点を共有する',()=>{
  const g=pedGeometry();
  const flat=g.index?g.toNonIndexed():g;
  const hash=createHash('sha256');
  let bytes=g.index?.array.byteLength||0;
  for(const name of ['position','normal','aJ']){
    hash.update(flat.attributes[name].array);
    bytes+=g.attributes[name].array.byteLength;
  }
  const digest=hash.digest('hex');
  console.log({vertices:g.attributes.position.count,bytes,digest});
  assert.ok(g.index);
  if(process.env.EXPECT_PED_HASH) assert.equal(digest,process.env.EXPECT_PED_HASH);
});

import {Scene} from 'three';
import {Crowd} from '../../src/peds.js';
test('遠方から戻った群衆の色・位置と転倒状態が描画枠に対応する',()=>{
  const edge={len:50,cls:'footway',pts:[0,0,0,50],w:2};
  const world={edges:[edge],buildingAt:()=>false,edgePoint(e,s,o){Object.assign(o,{x:0,z:s,dx:0,dz:1});}};
  const c=new Crowd(world,new Scene(),3,0);
  const {aC1,aC2,aP}=c.mesh.geometry.attributes;
  const colors=[aC1.array.slice(),aC2.array.slice()];
  const tick=()=>c.update(1/60,0,{x:0,z:0},1,[]);
  for(const p of c.peds) Object.assign(p,{dead:true,fall:1,rh:0,x:170,z:0});
  tick();
  assert.equal(c.mesh.count,0);
  c.peds[2].x=10;
  tick();
  assert.equal(c.mesh.count,1);
  assert.equal(c.mesh.instanceMatrix.array[12],10);
  assert.equal(aP.getY(0),0);
  assert.equal(aP.getZ(0),0);
  assert.deepEqual(aC1.array.slice(0,3),colors[0].slice(6));
  assert.deepEqual(aC2.array.slice(0,3),colors[1].slice(6));
  c.peds[0].x=1;
  tick();
  assert.equal(c.mesh.count,2);
  assert.deepEqual(aC1.array.slice(0,3),colors[0].slice(0,3));
  assert.equal(c.mesh.instanceMatrix.array[28],10);
});

test('服と傘は変更枠だけ転送し、描画前に人数が減っても未送信枠を保持する',()=>{
  const edge={len:50,cls:'footway',pts:[0,0,0,50],w:2};
  const world={edges:[edge],buildingAt:()=>false,edgePoint(e,s,o){Object.assign(o,{x:0,z:s,dx:0,dz:1});}};
  const c=new Crowd(world,new Scene(),280,0);
  const {aC1,aC2}=c.mesh.geometry.attributes;
  const tick=()=>c.update(1/60,0,{x:0,z:0},1,[]);
  for(const p of c.peds) Object.assign(p,{dead:true,fall:1,rh:0,x:p.i<3?10:200,z:0});
  tick();
  c.peds[2].x=200;
  c.peds[3].x=10;
  tick();
  for(const a of [aC1,aC2]) assert.deepEqual(a.updateRanges,[{start:6,count:3}]);
  c.peds[0].x=200;
  tick();
  for(const a of [aC1,aC2]){
    assert.deepEqual(a.updateRanges,[{start:0,count:9}]);
    a.clearUpdateRanges();
  }
  const versions=[aC1.version,aC2.version];
  tick();
  assert.deepEqual([aC1.version,aC2.version],versions);
});

test('車を避ける群衆も描画位置から170m未満の人だけを送る', () => {
  const edge = {a:0,b:1,len:205,cls:'footway',pts:[0,0,0,205],w:2};
  const world = {
    nodeEdges:[[0],[0]], edges:[edge], buildingAt:()=>false,
    edgePoint(e,s,o) { Object.assign(o,{x:0,z:s,dx:0,dz:1}); }
  };
  const crowd = new Crowd(world,new Scene(),920,0);
  const focus = {x:10,z:0};
  const car = {x:0,z:60,r:5.5,v:10};
  for (let frame=0; frame<12; frame++) {
    crowd.update(1/60,frame/60,focus,1,[car]);
    const visible = crowd.peds.filter(p=>Math.hypot(p.rx-focus.x,p.rz-focus.z)<170);
    assert.ok(visible.some(p=>p.dodge>0));
    assert.ok(visible.length < crowd.N);
    assert.equal(crowd.mesh.count,visible.length);
    const matrices = crowd.mesh.instanceMatrix.array;
    visible.forEach((p,i)=>{
      assert.equal(matrices[i*16+12],Math.fround(p.rx));
      assert.equal(matrices[i*16+14],Math.fround(p.rz));
    });
  }
});
