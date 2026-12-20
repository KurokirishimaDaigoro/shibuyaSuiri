import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Scene, CylinderGeometry} from 'three';
import {World} from '../../src/world.js';
import {buildStreets} from '../../src/streets.js';

// Road texture and support pillars do not participate in traffic-light timing.
class SignalWorld extends World {
  buildMask() { this.MS=1; this.mask=new Uint8Array(2); this.maskK=0; }
  placePillars() {}
}

test('信号は交差点ごとに1回計算し、同時刻の再描画で色を再送しない',()=>{
  const w=new SignalWorld(JSON.parse(readFileSync(new URL('../../data/shibuya.json',import.meta.url))));
  const scene=new Scene();
  const {heads,updateSignals}=buildStreets(w,scene,[],{rt:{texture:null}});
  const boxes=scene.children.filter(m=>m.geometry.type==='BoxGeometry' && m.geometry.parameters.width===1);
  assert.equal(new Set(boxes.map(m=>m.geometry)).size,1);
  assert.equal(boxes.length,5);
  assert.equal(boxes[0].count,w.lamps.length*2);
  assert.equal(boxes[1].count,w.lamps.length);
  const n=new Set(heads.map(h=>h.sg)).size;
  const count=heads.reduce((sum,h)=>sum+(h.type==='car'?3:2),0);
  const lamps=scene.children.find(m=>m.geometry instanceof CylinderGeometry && m.count===count && m.instanceColor);
  assert.ok(lamps && n>0);
  const colors=lamps.instanceColor;
  assert.ok(colors.array.some(v=>v>1), "最初の描画から信号が点灯する");
  const displayed=colors.array.slice();
  colors.onUploadCallback();
  assert.equal(colors.updateRanges.length,0);
  let transferred=0;
  const original=w.signalState.bind(w);
  let calls=0;
  w.signalState=(sg,t)=>{calls++;return original(sg,t);};
  const hash=createHash('sha256');
  for(let i=0;i<280;i++){
    updateSignals(i/4);
    hash.update(colors.array);
    // Skip every other draw to exercise merging pending signal changes.
    if(i%2===0) continue;
    assert.ok(colors.updateRanges.length<=1);
    for(const {start,count} of colors.updateRanges){
      displayed.set(colors.array.subarray(start,start+count),start);
      transferred+=count;
    }
    colors.clearUpdateRanges();
    assert.deepEqual(displayed,colors.array);
  }
  assert.ok(transferred>0 && transferred<140*colors.array.length);
  const version=colors.version;
  const total=calls;
  updateSignals(279/4);
  const digest=hash.digest('hex');
  console.log({n,heads:heads.length,total,version,repeated:colors.version-version,digest});
  assert.equal(total,n*280);
  assert.equal(colors.version,version);
  if(process.env.EXPECT_SIGNAL_HASH) assert.equal(digest,process.env.EXPECT_SIGNAL_HASH);
});

test('信号の切替境界・負時刻・位相差を保ち、同じ状態を安全に共有する',()=>{
  const state=(scramble,t,phase=0)=>World.prototype.signalState({scramble,phase},t);
  assert.deepEqual(state(true,64),{g:[2,2],ped:true,pedBlink:true,all:true});
  assert.deepEqual(state(true,67),{g:[2,2],ped:false,pedBlink:false,all:true});
  assert.deepEqual(state(false,28),{g:[2,0],ped:false,pedG:[1,0]});
  for(const [scramble,period,changes] of [
    [false,56,[0,23,26,28,51,54]],
    [true,70,[0,22,25,27,47,50,52,64,67]]
  ]){
    for(const t of changes){
      const current=state(scramble,t);
      assert.notDeepEqual(current,state(scramble,t-.001));
      assert.deepEqual(current,state(scramble,t-period-.25,.25));
      assert.equal(current,state(scramble,t+.999));
      assert.ok(Object.isFrozen(current) && Object.isFrozen(current.g));
      if(!scramble) assert.ok(Object.isFrozen(current.pedG));
    }
  }
});
