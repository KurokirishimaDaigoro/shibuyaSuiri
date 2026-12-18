// Fixed 20-lane scene. One tick includes the grid rebuild and one query per vehicle.
import { Traffic } from '../../src/cars.js';
for(const count of [220,340]){
  const cars=Array.from({length:count},(_,i)=>({
    x:(i%20-10)*24,z:(Math.floor(i/20)-8)*25,h:0,len:4
  }));
  const traffic=Object.assign(Object.create(Traffic.prototype),{cars,grid:new Map()});
  const extra=[];
  const tick=()=>{
    traffic.buildGrid();
    let found=0;
    for(const c of cars) if(traffic.ahead(c,extra)===21) found++;
    return found;
  };
  for(let i=0;i<500;i++) tick();
  const samples=[];
  for(let i=0;i<11;i++){
    const start=performance.now();
    for(let j=0;j<500;j++) tick();
    samples.push((performance.now()-start)/500);
  }
  const seen=new Set();
  for(let i=0;i<100;i++){
    traffic.buildGrid();
    for(const bucket of traffic.grid.values()) seen.add(bucket);
  }
  console.log({count,found:tick(),expected:count-20,ms:samples.sort((a,b)=>a-b)[5],bucketArrays:seen.size});
}
