import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { Traffic } from '../../src/cars.js';
import { Game } from '../../src/game.js';
import { Crowd } from '../../src/peds.js';
import { Combat } from '../../src/combat.js';
import { makeWalls } from '../../src/districtEffects.js';
import { advanceNPC, canBoard, occupied } from '../../src/trafficSafety.js';

const vehicle = (z=0) => ({x:0,rx:0,z,rz:z,h:0,rh:0,v:10,len:4,wid:2});
const map = {R:500, road:()=>1, buildingAt:()=>false, collide(x,z,r,out){out.hit=false;}};
function traffic(...cars) {
  const t = Object.assign(Object.create(Traffic.prototype), {cars,grid:new Map()});
  t.buildGrid();
  return t;
}

test('駐車中も前方判定に含め、非表示車とNPC使用中の車を乗車対象から除く',()=>{
  const c=vehicle(), other={...vehicle(10),parked:true};
  const t=traffic(c,other);
  assert.equal(t.ahead(c,[]),6);
  assert.ok(canBoard(other));
  other.npc={};
  assert.ok(!canBoard(other));
  other.hidden=true;
  assert.equal(t.ahead(c,[]),40);
  assert.ok(!canBoard(other));
});

test('横切る車と接触する直前に停止し、相手を押し出さない',()=>{
  const c=vehicle(), other={...vehicle(3.3),rh:Math.PI/2};
  assert.equal(occupied(c,0,0,[c,other]),false);
  assert.equal(advanceNPC(c,.05,traffic(c,other),map,{},0),false);
  assert.deepEqual([c.z,c.v,c.brake,other.rz],[0,0,1,3.3]);
});

test('車道境界と車両前端の建物判定',()=>{
  for (const w of [{...map,road:(x,z)=>z<.25?1:0},{...map,collide(x,z,r,out){out.hit=z>1.5;}}]) {
    const c=vehicle();
    assert.equal(advanceNPC(c,.05,traffic(c),w,{},0),false);
    assert.equal(c.z,0);
  }
});

function drive(path,obstacle) {
  const c=vehicle(), h={inCar:c,ai:{path,pi:0,dest:path.at(-1)},root:{},col:{}};
  const game=Object.assign(Object.create(Game.prototype),{player:{x:0,z:0},world:map,crowd:{scare(){}},traffic:traffic(c,...(obstacle?[obstacle]:[]))});
  for(let i=0;i<(obstacle?100:1)&&h.inCar;i++) game.aiDrive(h,.05);
  return {c,h};
}

test('直角交差点の手前は直進時より減速する',()=>{
  const turn=drive([[0,10],[30,10]]).c;
  assert.ok(turn.v < 10 && turn.v < drive([[0,10],[0,40]]).c.v);
});

test('プレイヤー車が進路を塞ぐと停車して降りる',()=>{
  const {c,h}=drive([[0,40]],vehicle(5));
  assert.equal(h.inCar,null);
  assert.ok(c.parked && c.z<=1);
});

for (const outside of [true,false]) test('群衆の予備配置から更新可能 '+(outside?'距離外':'全候補が建物内'),()=>{
  const edge={len:50,cls:'footway',pts:[0,0,0,50],w:2};
  const w={edges:[edge],buildingAt:()=>!outside,edgePoint(e,s,o){Object.assign(o,{x:outside?700:0,z:s,dx:0,dz:1});}};
  const crowd=new Crowd(w,new Scene(),1,0);
  const p=crowd.peds[0];
  assert.ok(p.e && Number.isFinite(p.rx) && Number.isFinite(p.rz));
  crowd.update(.01,0,{x:p.rx,z:p.rz},0,[]);
  assert.ok(Number.isFinite(p.x));
});

test('警察キャラクターの判定は通行人を除外する',()=>{
  const ctx={actors:[],W:map,crowd:{peds:[{rx:0,rz:3}]},traffic:traffic()};
  const cast=police=>Combat.prototype.cast.call(ctx,{police},{x:0,y:1,z:0},{x:0,y:0,z:1},10);
  assert.equal(cast(true).mob,null);
  assert.equal(cast(false).kind,'mob');
});

test('封鎖予告から確定に移ると壁の描画範囲も移る',()=>{
  const g={closed:new Set(),pending:{i:0},walls:makeWalls(),dcells:[[[0,0]]],districtAt:()=>1};
  Game.prototype.updateWalls.call(g);
  assert.deepEqual(g.walls.map(w=>w.count),[0,4]);
  g.pending=null; g.closed.add(0);
  Game.prototype.updateWalls.call(g);
  assert.deepEqual(g.walls.map(w=>w.count),[4,0]);
  assert.ok(g.walls[0].boundingSphere.radius>0);
});

test('200mを超えても描画範囲内なら詰まり復帰時に壁判定を通す',()=>{
  let checks=0;
  const world={collide(x,z,r,out){checks++; Object.assign(out,{x,z,hit:true,nx:-1,nz:0});}};
  const game={world,player:{x:0,z:0},elapsed:5,fr:4,traffic:traffic()};
  const h={x:225,z:0,h:0,root:{},col:{},firing:0,ai:{t:2,cd:0,path:[[240,0]],pi:0,noclipT:7},
    animate(){},move(dt,dir,speed,w){assert.equal(w,world);assert.ok(Math.abs(Math.sin(dir))<.001);}};
  Game.prototype.aiUpdate.call(game,h,.05,{});
  assert.equal(checks,1);
  assert.equal(h.root.visible,true);
});

function trappedWalker() {
  const world = {collide(x,z,r,out){Object.assign(out,{x,z,hit:true,nx:-1,nz:0});}};
  const game = {world,player:{x:0,z:0},elapsed:5,fr:4,traffic:traffic()};
  const ai = {t:20,cd:0,path:[[20,0],[40,0]],pi:0,dest:[40,0],bestD:40,ncPi:0};
  const h = {x:0,z:0,h:0,root:{},col:{},ai,animate(){},move(){}};
  return {game,h,ai,tick(){Game.prototype.aiUpdate.call(game,h,.05,{});game.elapsed+=.05;}};
}

test('壁沿いで2回詰まったら経由点まで進み、到達時に判定を戻す',()=>{
  const {h,ai,tick}=trappedWalker();
  ai.stuck=1;
  tick();
  assert.equal(h.x,0);
  ai.stuck=2;
  tick();
  assert.ok(h.x>0);
  h.x=19;
  tick();
  assert.equal(ai.pi,1);
  assert.equal(h.x,19);
  assert.equal(ai.passTarget,null);
  assert.equal(ai.stuck,0);
});

test('壁沿いで4秒近づけなければ復帰し、再探索先には引き継がない',()=>{
  const {h,ai,tick}=trappedWalker();
  ai.dT=3.96;
  tick();
  assert.equal(ai.passTarget,ai.path[0]);
  tick();
  assert.ok(h.x>0);
  const before=h.x;
  ai.path=[[30,0]];
  tick();
  assert.equal(h.x,before);
  assert.equal(ai.passTarget,null);
});

test('目的地に近づけた場合は壁沿いを続ける',()=>{
  const {ai,tick}=trappedWalker();
  ai.bestD=45;
  ai.dT=3.96;
  tick();
  assert.equal(ai.dT,0);
  assert.ok(!ai.passTarget);
});

test('再探索前に詰まりが2回あっても新経路で即座に壁を抜けない',()=>{
  const {game,h,ai,tick}=trappedWalker();
  Object.assign(ai,{stuck:2,noclipT:8,stT:1.99});
  game.nav={path:()=>[[0,30]]};
  Game.prototype.goTo.call(game,h,0,30,'fetch');
  tick();
  assert.equal(h.z,0);
  assert.equal(ai.stuck,0);
  assert.equal(ai.ncPi,null);
});

test('壁沿いを始める前の停滞時間を救済判定に含めない',()=>{
  const {game,ai,tick}=trappedWalker();
  Object.assign(ai,{ncPi:null,dT:3.91,stT:2,sx:0,sz:0});
  game.R=()=>.25;
  tick();
  tick();
  assert.equal(ai.stuck,1);
  assert.ok(!ai.passTarget);
  assert.equal(ai.dT,.05);
});

test('追跡の経路を1.25秒ごとに更新しても壁際の停滞を検知する',()=>{
  const {game,h,ai,tick}=trappedWalker();
  game.R=()=>.25;
  game.nav={path:()=>[[20,0]]};
  game.world.collide=(x,z,r,out)=>Object.assign(out,{x:0,z:0,hit:true,nx:-1,nz:0});
  h.grudge={x:20,z:0};
  const replan=()=>Game.prototype.goTo.call(game,h,20,0,'stalk');
  for(let i=0;i<85;i++){
    if(i%25===0) replan();
    tick();
    if(i===45) assert.equal(ai.stuck,1);
    if(ai.passTarget) break;
  }
  assert.equal(ai.passTarget,ai.path[0]);
  replan();
  assert.equal(ai.passTarget,null);
  assert.equal(ai.stuck,0);
  assert.equal(ai.ncPi,null);
});
