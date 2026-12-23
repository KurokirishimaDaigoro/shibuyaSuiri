import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {Gang} from '../../src/gang.js';

test('ギャングの関節と材質は独立、同型の形状は共有',()=>{
  const g=new Gang({scene:new Scene(),nearWalk:(x,z)=>[x,z],combat:{remove(){}}});
  const geometries=new Set();
  let calls=0, triangles=0, bytes=0;
  for(const h of g.members){
    h.root.visible=true;
    h.root.traverseVisible(m=>{
      if(!m.isMesh)return;
      calls++;
      const geo=m.geometry;
      triangles+=(geo.index?.count??geo.attributes.position.count)/3;
      if(!geometries.has(geo)){
        geometries.add(geo);
        for(const a of Object.values(geo.attributes))bytes+=a.array.byteLength;
        bytes+=geo.index?.array.byteLength??0;
      }
    });
  }
  console.log({calls,triangles,bytes,unique:geometries.size});
  const [a,b]=g.members;
  assert.notEqual(a.hips,b.hips);
  assert.notEqual(a.jacketMat,b.jacketMat);
  assert.equal(a.hips.children[0].geometry,b.hips.children[0].geometry);
  assert.ok(calls<=18*g.members.length);
});
