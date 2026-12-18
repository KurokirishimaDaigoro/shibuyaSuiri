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
