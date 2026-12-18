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
