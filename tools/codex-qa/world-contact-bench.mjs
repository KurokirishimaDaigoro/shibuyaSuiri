import {readFileSync} from 'node:fs';
import {World,rng} from '../../src/world.js';
class CollisionWorld extends World {
  buildMask() {}
  buildSignals() {}
}
const data = JSON.parse(readFileSync(new URL('../../data/shibuya.json',import.meta.url)));
const w = new CollisionWorld({...data, nodes:[], edges:[]});
const random = rng(721);
const points = Array.from({length:10000},(_,i)=>[(random()-.5)*1000,(random()-.5)*1000,i%2?.35:1.32]);
const out = {};
function run() {
  let hits = 0;
  for (const [x,z,r] of points) if (w.collide(x,z,r,out).hit) hits++;
  return hits;
}
for(let i=0;i<5;i++) run();
const times = Array.from({length:11},()=>{
  const start = performance.now();
  run();
  return performance.now()-start;
});
console.log({hits:run(),entries:w.grid.reduce((sum,a)=>sum+a.length,0),medianMs:times.sort((a,b)=>a-b)[5]});
