// Fixed road, seeded Traffic. No AI or GPU timing in the CPU update benchmark.
import { Scene } from 'three';
import { Traffic } from '../../src/cars.js';

export function fixture(count) {
  const world = {
    edges:[{drive:true,len:760,w:10,cls:'primary'}],
    edgePoint(e,s,out){Object.assign(out,{x:0,z:s-380,dx:0,dz:1});}
  };
  const t=new Traffic(world,new Scene(),count);
  for(const c of t.cars) c.ai=false;
  return t;
}

export function measure(count) {
  const t=fixture(count), focus={x:0,z:0}, extra=[];
  const tick=()=>t.update(1/60,0,focus,extra,true);
  for(let i=0;i<300;i++) tick();
  const times=[];
  for(let n=0;n<11;n++){
    const start=performance.now();
    for(let j=0;j<300;j++) tick();
    times.push((performance.now()-start)/300);
  }
  const buffers=new Set();
  let triangles=0;
  for(const m of Object.values(t.meshes)){
    triangles+=m.count*(m.geometry.index?.count ?? m.geometry.attributes.position.count)/3;
    for(const g of [m.geometry,t.geo?.[t.cars.find(c=>c.mesh===m).type]]){
      if(!g) continue;
      if(g.index) buffers.add(g.index.array.buffer);
      for(const a of Object.values(g.attributes)) buffers.add(a.array.buffer);
    }
  }
  return {count,total:t.cars.length,visible:t.cars.filter(c=>Math.hypot(c.rx,c.rz)<300).length,
    bytes:[...buffers].reduce((n,b)=>n+b.byteLength,0),triangles,ms:times.sort((a,b)=>a-b)[5]};
}
