import test from 'node:test';
import assert from 'node:assert/strict';
import {readSettings,presets} from '../../src/quality.js';
import {Sound} from '../../src/sound.js';

test('壊れた設定やストレージ拒否でも起動できる',()=>{
  assert.equal(readSettings(()=>{throw Error()},true).mode,'low');
  const read = data=>readSettings(()=>({getItem:()=>data}),false);
  assert.equal(read('{').mode,'medium');
  const s=read('{"mode":"constructor","volume":0,"custom":{"resolution":0,"distance":-1,"bloom":"no"}}');
  assert.equal(s.volume,0);
  assert.deepEqual(s.custom,presets.medium);
  assert.equal(s.mode,'medium');
});
test('低は高より画素と描画距離を抑え、反射とブルームを省く',()=>{
  const {low,medium,high}=presets;
  assert.ok(low.distance<medium.distance && medium.distance<high.distance);
  assert.ok(low.resolution<medium.resolution && medium.resolution<high.resolution);
  assert.ok(!low.reflection&&!low.bloom&&high.bloom&&high.reflection);
});
test('音声開始前に無音にでき、開始後の変更はマスターへ届く',()=>{
  const s=new Sound();
  s.setVolume(0);assert.equal(s.volume,0);
  const calls=[];
  s.ctx={currentTime:2};
  s.master={gain:{setTargetAtTime:(...args)=>calls.push(args)}};
  s.setVolume(40);s.setVolume(0);
  assert.deepEqual(calls,[[.4,2,.01],[0,2,.01]]);
});

test('低速時のFPSを0に丸めずに比較できる',async()=>{
  const {formatFPS}=await import('../../src/quality.js');
  assert.equal(formatFPS(.321),'0.32 fps');
  assert.equal(formatFPS(59.9),'60 fps');
});
