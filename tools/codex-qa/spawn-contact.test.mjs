import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene} from 'three';
import {World} from '../../src/world.js';
import {Traffic} from '../../src/cars.js';
import {occupied} from '../../src/trafficSafety.js';

// Keep the actual Shibuya road graph without creating the canvas and building data.
class RoadGraph extends World {
  buildGrid() {}
  markUnderpasses() {}
  buildMask() {}
  placePillars() {}
  buildSignals() {}
}
const data=JSON.parse(readFileSync(new URL('../../data/shibuya.json',import.meta.url)));
const world=new RoadGraph({...data,buildings:[]});
for(const count of [220,340]){
  test(`渋谷の初期配置で車体が重ならない（設定${count}台）`,()=>{
    const {cars}=new Traffic(world,new Scene(),count);
    const overlap=cars.filter(c=>occupied(c,c.x,c.z,cars));
    console.log(count,cars.length,overlap.length);
    assert.equal(overlap.length,0);
  });
}
