import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD } from '../../src/hud.js';
import data from '../../data/shibuya.json' with {type:'json'};

const cells = [];
for (let x=-540; x<=540; x+=30) for (let z=-540; z<=540; z+=30) {
  if (Math.hypot(x,z)<560) cells.push([x,z]);
}
const k = 1800/(2*data.R);
for (const kmh of [null, 0, 100]) {
  test('ミニマップの円にかかる封鎖セルを残し、遠いセルを描かない '+(kmh===null?'徒歩':kmh+'km/h'), () => {
    const zoom = kmh===null ? .8 : 1.05 + kmh/200;
    const calls = new Set();
    const mg = new Proxy({
      fillRect(x,y,w) {
        if (w!==400) calls.add([Math.round((x+15*k)/k),Math.round((y+15*k)/k)].join());
      }
    },{get:(obj,key)=>obj[key] ?? (()=>{})});
    const hud = {mg, mini:{width:400}, W:{R:data.R}, mapK:k, pins:[], t:0};
    HUD.prototype.drawMini.call(hud,{x:0,z:0,heading:0,camYaw:.72,inCar:kmh!==null,kmh,
      marks:[{cells,size:30,c:'#ff0000'}]});
    for (const [x,z] of cells) {
      const dx=Math.max(0,Math.abs(x)-15), dz=Math.max(0,Math.abs(z)-15);
      if (Math.hypot(dx,dz)*k <= 198*zoom) assert.ok(calls.has([x,z].join()),'端のセル '+[x,z]);
      if (Math.hypot(dx,dz)*k > 200*zoom+1) assert.ok(!calls.has([x,z].join()),'遠いセル '+[x,z]);
    }
    console.log(kmh,cells.length,calls.size);
  });
}
