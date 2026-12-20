import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {carGeometries} from '../../src/cars.js';

test('車両5種類の頂点を共有し、描画順の位置・法線・部品番号を維持する',()=>{
  const models=Object.values(carGeometries());
  const hash=createHash('sha256');
  let vertices=0, bytes=0, corners=0;
  for(const g of models){
    const flat=g.index?g.toNonIndexed():g;
    corners+=flat.attributes.position.count;
    vertices+=g.attributes.position.count;
    bytes+=g.index?.array.byteLength||0;
    for(const name of ['position','normal','part']){
      bytes+=g.attributes[name].array.byteLength;
      hash.update(Float32Array.from(flat.attributes[name].array));
    }
  }
  const digest=hash.digest('hex');
  console.log({vertices,corners,bytes,digest});
  assert.equal(models.length,5);
  assert.ok(vertices<corners);
  if(process.env.EXPECT_CAR_HASH) assert.equal(digest,process.env.EXPECT_CAR_HASH);
});

test('車両の部品番号を正規化せず1バイトで保持する',()=>{
  for(const g of Object.values(carGeometries())){
    const part=g.attributes.part;
    assert.equal(part.array.BYTES_PER_ELEMENT,1);
    assert.equal(part.normalized,false);
    assert.equal(part.count,g.attributes.position.count);
  }
});

import {Mesh, Raycaster, Vector3} from 'three';

test('全車種で灯火とナンバープレートが車体に埋まらない',()=>{
  const hidden=[];
  for(const [type,g] of Object.entries(carGeometries())){
    const mesh=new Mesh(g);
    const {part,position}=g.attributes;
    for(const sign of [1,-1]) for(const id of [sign===1?4:5,6,8]){
      for(const side of id===6?[0]:[-1,1]){
        const center=new Vector3();
        let count=0;
        for(let i=0;i<part.count;i++){
          if(part.getX(i)!==id || position.getZ(i)*sign<=0 || (side && position.getX(i)*side<=0)) continue;
          center.add(new Vector3().fromBufferAttribute(position,i));
          count++;
        }
        assert.ok(count);
        center.divideScalar(count);
        center.z=10*sign;
        const hit=new Raycaster(center,new Vector3(0,0,-sign)).intersectObject(mesh)[0];
        if(!hit || part.getX(hit.face.a)!==id) hidden.push({type,sign,id,side});
      }
    }
  }
  console.log('hidden',hidden.length);
  assert.deepEqual(hidden,[]);
});

test('タイヤとホイールの端面で同じ位置と法線の中心頂点を共有する',()=>{
  for(const g of Object.values(carGeometries())){
    const {position:p,normal:n,part}=g.attributes;
    for(let i=1;i<p.count;i++){
      if (part.getX(i) !== part.getX(i-1) || ![2,3].includes(part.getX(i))) continue;
      const duplicate = [p,n].every(a=>a.getX(i)===a.getX(i-1) &&
        a.getY(i)===a.getY(i-1) && a.getZ(i)===a.getZ(i-1));
      assert.equal(duplicate,false);
    }
  }
});
