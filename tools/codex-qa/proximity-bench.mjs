import {findExit} from '../../src/vehicleProximity.js';
const world = {R:1000, collide(x,z,r,out){out.hit=false;}, buildingAt(){return false;}};
const own = {x:0,z:0,h:0,wid:2,len:4};
const cars = Array.from({length:340},(_,i)=>({
  rx:20+i, rz:i%60, rh:i*.13, wid:2, len:4
}));
function run(){
  for(let i=0;i<1000;i++) findExit(own,cars,world);
}
run();
const samples = Array.from({length:11},()=>{
  const start = performance.now();
  run();
  return performance.now()-start;
});
console.log('1000 exits, 340 distant cars, median ms',samples.sort((a,b)=>a-b)[5]);
